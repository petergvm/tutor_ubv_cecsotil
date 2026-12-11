<?php
defined('MOODLE_INTERNAL') || die();

class block_tutor_ia extends block_base {

    public function init() {
        $this->title = get_string('pluginname', 'block_tutor_ia');
    }

    public function applicable_formats() {
        return ['course-view' => true, 'course-view-*' => true];
    }

    public function get_content() {
        global $PAGE, $COURSE, $USER, $OUTPUT;

        if ($this->content !== null) {
            return $this->content;
        }

        $context = context_course::instance($COURSE->id);
        $es_docente = has_capability('moodle/course:update', $context);
        $es_admin = is_siteadmin();

        $modinfo = get_fast_modinfo($COURSE);
        $secciones = [];
        $opciones_chat_html = '<option value="">Todas las secciones (curso completo)</option>';
        $opciones_subida_html = '';
        $opciones_subida_est_html = '<option value="-1">Todas las secciones (curso completo)</option>';

        foreach ($modinfo->get_section_info_all() as $secnum => $secinfo) {
            $secname = get_section_name($COURSE, $secinfo);
            $es_visible = (bool)$secinfo->visible;
            $suffix = $es_visible ? '' : ' (Oculta)';

            // El docente ve todas las secciones; el estudiante solo las visibles.
            if ($es_docente || $es_visible) {
                $secciones[] = [
                    'num' => (int)$secnum,
                    'name' => $secname,
                    'visible' => $es_visible,
                ];
                $opciones_chat_html .= '<option value="' . (int)$secnum . '">' . s($secname . $suffix) . '</option>';
            }

            if ($es_docente) {
                $opciones_subida_html .= '<option value="' . (int)$secnum . '">' . s($secname . $suffix) . '</option>';
            } elseif ($es_visible) {
                $opciones_subida_est_html .= '<option value="' . (int)$secnum . '">' . s($secname) . '</option>';
            }
        }

        $PAGE->requires->js_call_amd('block_tutor_ia/chat', 'init', [
            $COURSE->id,
            $USER->id,
            fullname($USER),
            $es_docente,
            $secciones,
            $es_admin,
        ]);
        $PAGE->requires->css(new moodle_url('/blocks/tutor_ia/styles.css'));
        $logo_url = (new moodle_url('/blocks/tutor_ia/pix/tutor_ia_logo.png'))->out(false);

        // Panel del docente (botón accesible + SVGs propios para evitar artefactos de fuentes)
        $panel_docente = '';
        if ($es_docente) {
            $panel_docente = '
                <div class="tutor-ia-admin" id="tutor-ia-admin-panel">
                    <button type="button" id="tutor-ia-admin-toggle" class="tutor-ia-admin-title" aria-expanded="false" aria-controls="tutor-ia-admin-body">
                        <span class="tutor-ia-admin-title-left">
                            <svg class="tutor-ia-svg-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                                <polyline points="14 2 14 8 20 8"></polyline>
                                <line x1="16" y1="13" x2="8" y2="13"></line>
                                <line x1="16" y1="17" x2="8" y2="17"></line>
                            </svg>
                            <span>Administración de documentos</span>
                        </span>
                        <svg class="tutor-ia-admin-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <polyline points="6 9 12 15 18 9"></polyline>
                        </svg>
                    </button>

                    <div id="tutor-ia-admin-body" class="tutor-ia-admin-body">
                        <form id="tutor-ia-upload-form" class="tutor-ia-upload-form" enctype="multipart/form-data">
                            <div class="tutor-ia-upload-section-row">
                                <label for="tutor-ia-upload-section" class="tutor-ia-field-label">
                                    <i class="fa fa-folder-open-o"></i> Subir a la sección:
                                </label>
                                <select id="tutor-ia-upload-section" class="tutor-ia-select">
                                    ' . $opciones_subida_html . '
                                </select>
                            </div>
                            <label for="tutor-ia-file" class="tutor-ia-file-label">
                                <i class="fa fa-upload"></i> Seleccionar PDF
                            </label>
                            <input type="file" id="tutor-ia-file" accept="application/pdf" required>
                            <span id="tutor-ia-file-name" class="tutor-ia-file-name">Sin archivo seleccionado</span>
                            <button type="submit" class="btn btn-primary btn-sm" id="tutor-ia-upload-btn">
                                <i class="fa fa-cloud-upload"></i> Subir
                            </button>
                        </form>
                        <div id="tutor-ia-upload-status" class="tutor-ia-status"></div>

                        <div class="tutor-ia-doc-section">
                            <h6 class="tutor-ia-doc-title"><i class="fa fa-files-o"></i> Documentos cargados</h6>
                            <ul id="tutor-ia-doc-list" class="tutor-ia-doc-list"></ul>
                        </div>
                    </div>
                </div>
            ';
        }

        // Panel del estudiante (subir 1 PDF de apuntes personales de máx. 10 MB por curso)
        $panel_estudiante = '';
        if (!$es_docente) {
            $panel_estudiante = '
                <div class="tutor-ia-admin tutor-ia-notes-panel" id="tutor-ia-notes-panel">
                    <button type="button" id="tutor-ia-notes-toggle" class="tutor-ia-admin-title" aria-expanded="false" aria-controls="tutor-ia-notes-body">
                        <span class="tutor-ia-admin-title-left">
                            <svg class="tutor-ia-svg-icon" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                                <path d="M12 20h9"></path>
                                <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
                            </svg>
                            <span>Mis apuntes (PDF)</span>
                        </span>
                        <svg class="tutor-ia-admin-chevron" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                            <polyline points="6 9 12 15 18 9"></polyline>
                        </svg>
                    </button>

                    <div id="tutor-ia-notes-body" class="tutor-ia-admin-body">
                        <p class="tutor-ia-notes-hint">Sube tus apuntes personales (máx. 1 PDF de 10 MB) para que el tutor los combine con el material de clase.</p>
                        <form id="tutor-ia-notes-form" class="tutor-ia-upload-form" enctype="multipart/form-data">
                            <div class="tutor-ia-upload-section-row">
                                <label for="tutor-ia-notes-section" class="tutor-ia-field-label">
                                    <i class="fa fa-folder-open-o"></i> Sección del apunte:
                                </label>
                                <select id="tutor-ia-notes-section" class="tutor-ia-select">
                                    ' . $opciones_subida_est_html . '
                                </select>
                            </div>
                            <label for="tutor-ia-notes-file" class="tutor-ia-file-label">
                                <i class="fa fa-upload"></i> Seleccionar PDF
                            </label>
                            <input type="file" id="tutor-ia-notes-file" accept="application/pdf" required>
                            <span id="tutor-ia-notes-file-name" class="tutor-ia-file-name">Sin archivo seleccionado</span>
                            <button type="submit" class="btn btn-primary btn-sm" id="tutor-ia-notes-upload-btn">
                                <i class="fa fa-cloud-upload"></i> Subir apunte
                            </button>
                        </form>
                        <div id="tutor-ia-notes-status" class="tutor-ia-status"></div>

                        <div class="tutor-ia-doc-section">
                            <h6 class="tutor-ia-doc-title"><i class="fa fa-file-pdf-o"></i> Tu apunte guardado</h6>
                            <ul id="tutor-ia-notes-list" class="tutor-ia-doc-list"></ul>
                        </div>
                    </div>
                </div>
            ';
        }

        $this->content = new stdClass();
        $this->content->text = '
            <div id="tutor-ia-container" class="tutor-ia-container">
                <div class="tutor-ia-chat-header">
                    <div class="tutor-ia-header-info">
                        <div class="tutor-ia-avatar">
                            <img src="' . s($logo_url) . '" alt="Tutor IA UBV" class="tutor-ia-avatar-img">
                        </div>
                        <div class="tutor-ia-header-text">
                            <strong>Tutor IA</strong>
                            <small>Asistente académico · CECSOTIL</small>
                        </div>
                    </div>
                    <div class="tutor-ia-header-actions">
                        <button type="button" id="tutor-ia-new-chat-btn" class="tutor-ia-header-btn" title="Iniciar un nuevo tema (guarda la conversación actual en el historial)" aria-label="Nuevo tema">
                            <i class="fa fa-plus"></i>
                            <span class="tutor-ia-btn-label">Nuevo tema</span>
                        </button>
                        <button type="button" id="tutor-ia-clear-btn" class="tutor-ia-header-btn" title="Limpiar chat actual" aria-label="Limpiar chat">
                            <i class="fa fa-eraser"></i>
                            <span class="tutor-ia-btn-label">Limpiar</span>
                        </button>
                        <button type="button" id="tutor-ia-fullscreen-btn" class="tutor-ia-fullscreen-btn" title="Expandir a pantalla completa" aria-label="Expandir a pantalla completa" aria-expanded="false">
                            <i class="fa fa-expand"></i>
                            <span class="tutor-ia-fullscreen-label">Expandir</span>
                        </button>
                    </div>
                </div>

                <div class="tutor-ia-workspace">
                    <div class="tutor-ia-side-panel">
                        <div class="tutor-ia-section-filter-wrap">
                            <label for="tutor-ia-section-filter" class="tutor-ia-section-label tutor-ia-filter-label">
                                <i class="fa fa-book"></i> Sección / Clase a consultar
                            </label>
                            <select id="tutor-ia-section-filter" class="tutor-ia-select" aria-label="Filtrar tutor por sección del curso">
                                ' . $opciones_chat_html . '
                            </select>
                        </div>

                        <div class="tutor-ia-quick-section">
                            <div class="tutor-ia-section-label">
                                <i class="fa fa-bolt"></i> Funciones rápidas
                            </div>
                            <div class="tutor-ia-quick-actions">
                                <button type="button" class="tutor-ia-chip" data-action="resumen">
                                    <span class="tutor-ia-chip-icon"><i class="fa fa-list-alt"></i></span>
                                    <span class="tutor-ia-chip-text">
                                        <strong>Resumen</strong>
                                        <small>Síntesis estructurada del tema en curso</small>
                                    </span>
                                </button>
                                <button type="button" class="tutor-ia-chip" data-action="ideas">
                                    <span class="tutor-ia-chip-icon"><i class="fa fa-lightbulb-o"></i></span>
                                    <span class="tutor-ia-chip-text">
                                        <strong>Ideas principales</strong>
                                        <small>Conceptos clave y puntos esenciales</small>
                                    </span>
                                </button>
                                <button type="button" class="tutor-ia-chip" data-action="cuestionario">
                                    <span class="tutor-ia-chip-icon"><i class="fa fa-question-circle"></i></span>
                                    <span class="tutor-ia-chip-text">
                                        <strong>Cuestionario</strong>
                                        <small>5 preguntas de repaso con respuestas</small>
                                    </span>
                                </button>
                            </div>
                        </div>

                        <div class="tutor-ia-history-section">
                            <div class="tutor-ia-section-label">
                                <i class="fa fa-history"></i> Historial de conversaciones
                            </div>
                            <ul id="tutor-ia-history-list" class="tutor-ia-history-list">
                                <li class="tutor-ia-empty">Aún no hay conversaciones guardadas.</li>
                            </ul>
                        </div>
                        ' . $panel_docente . $panel_estudiante . '
                    </div>

                    <div class="tutor-ia-chat-main">
                        <div id="tutor-ia-messages" class="tutor-ia-messages" aria-live="polite">
                            <div class="tutor-ia-welcome">
                                <i class="fa fa-hand-paper-o"></i> ¡Hola! Soy tu tutor académico. Pregúntame sobre el material de la unidad.
                            </div>
                        </div>

                        <div class="tutor-ia-input-area">
                            <textarea id="tutor-ia-input" class="tutor-ia-input" rows="2" placeholder="Escribe tu consulta aquí..."></textarea>
                            <button type="button" id="tutor-ia-send" class="tutor-ia-send" title="Enviar">
                                <i class="fa fa-paper-plane"></i>
                            </button>
                        </div>

                        <div id="tutor-ia-status" class="tutor-ia-thinking"></div>
                    </div>
                </div>
            </div>
        ';
        return $this->content;
    }
}