<?php
namespace local_autoconfirm;

defined('MOODLE_INTERNAL') || die();

/**
 * Confirma automáticamente usuarios registrados por formulario de email en entornos sin SMTP.
 */
class observer {
    public static function user_created(\core\event\user_created $event): void {
        global $DB;

        $user = $DB->get_record('user', ['id' => $event->objectid], 'id, auth, confirmed, deleted');
        if ($user && empty($user->deleted) && empty($user->confirmed) && $user->auth === 'email') {
            $DB->set_field('user', 'confirmed', 1, ['id' => $user->id]);
        }
    }
}
