<?php
require_once('../../config.php');
require_once($CFG->dirroot . '/course/lib.php');
require_login();

header('Content-Type: application/json');

try {
    $fileid = required_param('fileid', PARAM_INT);
    $fs = get_file_storage();
    $file = $fs->get_file_by_id($fileid);

    if (!$file) {
        echo json_encode(['status' => 'error', 'message' => 'Archivo no encontrado.']);
        exit;
    }

    $context = context::instance_by_id($file->get_contextid());
    $filearea = $file->get_filearea();
    $ownerid = (int)$file->get_userid();
    $es_admin = is_siteadmin();

    if ($filearea === 'apuntes') {
        $courseid = ($context->contextlevel == CONTEXT_COURSE) ? $context->instanceid : 0;
        if ($courseid) {
            $course = $DB->get_record('course', ['id' => $courseid], '*', MUST_EXIST);
            require_course_login($course, true);
        }
        if (($ownerid !== (int)$USER->id || (int)$file->get_itemid() !== (int)$USER->id) && !$es_admin) {
            throw new Exception('No tienes permiso para eliminar este apunte.');
        }
    } else {
        require_capability('moodle/course:update', $context);
        if ($ownerid !== (int)$USER->id && !$es_admin) {
            throw new Exception('Solo el docente que subió este PDF o un administrador puede eliminarlo.');
        }
    }

    $filename = $file->get_filename();
    $courseid = ($context->contextlevel == CONTEXT_COURSE) ? $context->instanceid : 0;

    $file->delete();

    // Solo los PDFs docentes publican recurso mod_resource en el curso
    $deleted_resources = 0;
    if ($filearea === 'pdfs' && $courseid) {
        $modinfo = get_fast_modinfo($courseid);
        foreach ($modinfo->get_instances_of('resource') as $cm) {
            $cmcontext = context_module::instance($cm->id);
            $area_files = $fs->get_area_files($cmcontext->id, 'mod_resource', 'content', 0, 'id DESC', false);
            foreach ($area_files as $af) {
                if (!$af->is_directory() && $af->get_filename() === $filename) {
                    course_delete_module($cm->id);
                    $deleted_resources++;
                    break;
                }
            }
        }
    }

    echo json_encode([
        'status' => 'ok',
        'deleted_course_resources' => $deleted_resources,
    ]);

} catch (Exception $e) {
    http_response_code(400);
    echo json_encode(['status' => 'error', 'message' => $e->getMessage()]);
}
