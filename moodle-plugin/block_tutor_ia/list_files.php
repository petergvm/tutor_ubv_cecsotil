<?php
require_once('../../config.php');
require_login();

$courseid = required_param('courseid', PARAM_INT);
$tipo = optional_param('tipo', 'docente', PARAM_ALPHA);
$context = context_course::instance($courseid);
$course = $DB->get_record('course', ['id' => $courseid], '*', MUST_EXIST);

header('Content-Type: application/json');

$es_estudiante = ($tipo === 'estudiante');
if ($es_estudiante) {
    require_course_login($course, true);
    if (!is_enrolled($context, $USER) && !is_siteadmin()) {
        http_response_code(403);
        echo json_encode([]);
        exit;
    }
    $filearea = 'apuntes';
    $itemid = (int)$USER->id;
} else {
    require_capability('moodle/course:update', $context);
    $filearea = 'pdfs';
    $itemid = 0;
}

$fs = get_file_storage();
$files = $fs->get_area_files($context->id, 'block_tutor_ia', $filearea, $itemid, 'timecreated DESC', false);

$result = [];
foreach ($files as $file) {
    if ($file->is_directory()) {
        continue;
    }
    $url = moodle_url::make_pluginfile_url(
        $file->get_contextid(),
        $file->get_component(),
        $file->get_filearea(),
        $file->get_itemid(),
        $file->get_filepath(),
        $file->get_filename()
    );
    $ownerid = (int)$file->get_userid();
    $result[] = [
        'fileid' => $file->get_id(),
        'filename' => $file->get_filename(),
        'filesize' => $file->get_filesize(),
        'timecreated' => $file->get_timecreated(),
        'userid' => $ownerid,
        'es_propietario' => ($ownerid === (int)$USER->id || is_siteadmin()),
        'download_url' => $url->out(false),
    ];
}

echo json_encode($result);
