<?php
defined('MOODLE_INTERNAL') || die();

/**
 * Sirve archivos PDF almacenados en las áreas 'pdfs' (docente) y 'apuntes' (privado del estudiante).
 */
function block_tutor_ia_pluginfile($course, $birecord_or_cm, $context, $filearea, $args, $forcedownload, array $options = []) {
    global $USER;

    if ($context->contextlevel != CONTEXT_COURSE) {
        return false;
    }

    if ($filearea !== 'pdfs' && $filearea !== 'apuntes') {
        return false;
    }

    require_course_login($course, true);

    $itemid = (int)array_shift($args);
    if ($filearea === 'apuntes' && $itemid !== (int)$USER->id && !is_siteadmin()) {
        return false;
    }

    $fs = get_file_storage();
    $filename = array_pop($args);
    $filepath = $args ? '/' . implode('/', $args) . '/' : '/';

    $file = $fs->get_file($context->id, 'block_tutor_ia', $filearea, $itemid, $filepath, $filename);
    if (!$file || $file->is_directory()) {
        return false;
    }

    send_stored_file($file, 86400, 0, $forcedownload, $options);
}
