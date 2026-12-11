<?php
require_once('../../config.php');
require_once($CFG->dirroot . '/course/modlib.php');
require_once($CFG->dirroot . '/lib/resourcelib.php');
require_login();

$courseid = required_param('courseid', PARAM_INT);
$section = optional_param('section', 0, PARAM_INT);
$tipo = optional_param('tipo', 'docente', PARAM_ALPHA);
$context = context_course::instance($courseid);

header('Content-Type: application/json');

/**
 * Busca si ya existe un recurso mod_resource en el curso con el mismo archivo.
 */
function tutor_ia_find_course_resource($courseid, $filename) {
    $fs = get_file_storage();
    $modinfo = get_fast_modinfo($courseid);
    $resources = $modinfo->get_instances_of('resource');

    foreach ($resources as $cm) {
        $cmcontext = context_module::instance($cm->id);
        $files = $fs->get_area_files($cmcontext->id, 'mod_resource', 'content', 0, 'id DESC', false);
        foreach ($files as $f) {
            if (!$f->is_directory() && $f->get_filename() === $filename) {
                return $cm->id;
            }
        }
    }
    return null;
}

try {
    $course = $DB->get_record('course', ['id' => $courseid], '*', MUST_EXIST);
    $es_estudiante = ($tipo === 'estudiante');

    if ($es_estudiante) {
        require_course_login($course, true);
        if (!is_enrolled($context, $USER) && !is_siteadmin()) {
            throw new Exception('No estás matriculado en este curso.');
        }
    } else {
        require_capability('moodle/course:update', $context);
    }

    if (!isset($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK) {
        throw new Exception('No se recibió el archivo o hubo un error en la subida.');
    }

    $filename = clean_param($_FILES['file']['name'], PARAM_FILE);
    if (empty($filename) || strtolower(pathinfo($filename, PATHINFO_EXTENSION)) !== 'pdf') {
        throw new Exception('Solo se permiten archivos en formato PDF.');
    }

    $filesize = (int)$_FILES['file']['size'];
    if ($es_estudiante && $filesize > 10 * 1024 * 1024) {
        throw new Exception('El archivo excede el límite máximo permitido de 10 MB.');
    }

    $tmpfile = $_FILES['file']['tmp_name'];
    $fs = get_file_storage();

    if ($es_estudiante) {
        $existing_notes = $fs->get_area_files($context->id, 'block_tutor_ia', 'apuntes', $USER->id, 'id DESC', false);
        foreach ($existing_notes as $note) {
            if (!$note->is_directory()) {
                throw new Exception('Solo puedes tener 1 archivo PDF de apuntes por curso. Elimina el actual si deseas subir otro.');
            }
        }
        $filearea = 'apuntes';
        $itemid = (int)$USER->id;
    } else {
        $filearea = 'pdfs';
        $itemid = 0;
        $existing = $fs->get_file($context->id, 'block_tutor_ia', 'pdfs', 0, '/', $filename);
        if ($existing) {
            if ((int)$existing->get_userid() !== (int)$USER->id && !is_siteadmin()) {
                throw new Exception('Ya existe un archivo con ese nombre subido por otro docente.');
            }
            $existing->delete();
        }
    }

    // 1. Guardar en Moodle File API registrando el userid del propietario
    $file_record = [
        'contextid' => $context->id,
        'component' => 'block_tutor_ia',
        'filearea' => $filearea,
        'itemid' => $itemid,
        'filepath' => '/',
        'filename' => $filename,
        'userid' => $USER->id,
        'timecreated' => time(),
        'timemodified' => time(),
    ];

    $storedfile = $fs->create_file_from_pathname($file_record, $tmpfile);

    // 2. Reenviar el archivo al backend FastAPI
    $backend_url = 'http://localhost:8000/ingest/';
    $cfile = new CURLFile($tmpfile, 'application/pdf', $filename);
    $post_data = [
        'file' => $cfile,
        'unidad_id' => $courseid,
        'docente_id' => fullname($USER),
        'seccion_id' => $section,
        'usuario_id' => (string)$USER->id,
        'rol_origen' => $es_estudiante ? 'estudiante' : 'docente',
    ];

    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, $backend_url);
    curl_setopt($ch, CURLOPT_POST, 1);
    curl_setopt($ch, CURLOPT_POSTFIELDS, $post_data);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_TIMEOUT, 120);
    $response = curl_exec($ch);
    $http_code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curl_error = curl_error($ch);
    curl_close($ch);

    if ($http_code !== 200) {
        $storedfile->delete();
        $detalle = $response ?: $curl_error;
        throw new Exception('El backend rechazó el archivo: ' . $detalle);
    }

    $backend_data = json_decode($response, true);

    // 3. Si es docente, publicar automáticamente como recurso Archivo (mod_resource) en el curso
    $course_cmid = null;
    $course_resource_created = false;
    $course_resource_error = null;

    if (!$es_estudiante) {
        $course_cmid = tutor_ia_find_course_resource($courseid, $filename);
        if (!$course_cmid) {
            try {
                $module = $DB->get_record('modules', ['name' => 'resource'], '*', MUST_EXIST);

                $draftitemid = file_get_unused_draft_itemid();
                $usercontext = context_user::instance($USER->id);
                $fs->create_file_from_storedfile([
                    'contextid' => $usercontext->id,
                    'component' => 'user',
                    'filearea' => 'draft',
                    'itemid' => $draftitemid,
                    'filepath' => '/',
                    'filename' => $filename,
                ], $storedfile);

                $moduleinfo = new stdClass();
                $moduleinfo->modulename = 'resource';
                $moduleinfo->module = $module->id;
                $moduleinfo->course = $course->id;
                $moduleinfo->section = $section;
                $moduleinfo->visible = 1;
                $moduleinfo->visibleoncoursepage = 1;
                $moduleinfo->name = pathinfo($filename, PATHINFO_FILENAME) ?: $filename;
                $moduleinfo->intro = '<p>Material de apoyo compartido desde Tutor IA.</p>';
                $moduleinfo->introformat = FORMAT_HTML;
                $moduleinfo->display = RESOURCELIB_DISPLAY_AUTO;
                $moduleinfo->showsize = 1;
                $moduleinfo->showtype = 1;
                $moduleinfo->showdate = 0;
                $moduleinfo->printintro = 1;
                $moduleinfo->filterfiles = 0;
                $moduleinfo->files = $draftitemid;

                $created = add_moduleinfo($moduleinfo, $course);
                $course_cmid = $created->coursemodule ?? null;
                $course_resource_created = !empty($course_cmid);
            } catch (Throwable $re) {
                $course_resource_error = $re->getMessage();
            }
        }
    }

    echo json_encode([
        'status' => 'ok',
        'tipo' => $es_estudiante ? 'estudiante' : 'docente',
        'moodle_fileid' => $storedfile->get_id(),
        'course_cmid' => $course_cmid,
        'course_resource_created' => $course_resource_created,
        'course_resource_error' => $course_resource_error,
        'filename' => $filename,
        'backend' => $backend_data,
    ]);

} catch (Exception $e) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => $e->getMessage()]);
}
