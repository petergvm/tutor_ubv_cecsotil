/* eslint-disable jsdoc/require-jsdoc, no-unused-vars */
define([], function() {
    return {
        init: function(courseId, userId, userName, esDocente, secciones, esAdmin) {
            var API_URL = 'http://localhost:8000';
            var unidadId = courseId;
            var wwwroot = M.cfg.wwwroot;
            var listaSecciones = Array.isArray(secciones) ? secciones : [];
            var mapaSecciones = {};
            listaSecciones.forEach(function(sec) {
                if (sec && typeof sec.num !== 'undefined') {
                    mapaSecciones[String(sec.num)] = sec.name || ('Sección ' + sec.num);
                }
            });

            var container = document.getElementById('tutor-ia-container');
            var fullscreenBtn = document.getElementById('tutor-ia-fullscreen-btn');
            var newChatBtn = document.getElementById('tutor-ia-new-chat-btn');
            var clearChatBtn = document.getElementById('tutor-ia-clear-btn');
            var historyList = document.getElementById('tutor-ia-history-list');
            var sectionFilter = document.getElementById('tutor-ia-section-filter');
            var adminPanel = document.getElementById('tutor-ia-admin-panel');
            var adminToggle = document.getElementById('tutor-ia-admin-toggle');
            var notesPanel = document.getElementById('tutor-ia-notes-panel');
            var notesToggle = document.getElementById('tutor-ia-notes-toggle');
            var messages = document.getElementById('tutor-ia-messages');
            var input = document.getElementById('tutor-ia-input');
            var sendBtn = document.getElementById('tutor-ia-send');
            var status = document.getElementById('tutor-ia-status');
            var quickButtons = document.querySelectorAll('.tutor-ia-quick-actions button');

            function obtenerSeccionSeleccionada() {
                if (!sectionFilter || sectionFilter.value === '') {
                    return null;
                }
                var parsed = parseInt(sectionFilter.value, 10);
                return isNaN(parsed) ? null : parsed;
            }

            function obtenerNombreSeccion(secNum) {
                if (secNum === null || typeof secNum === 'undefined' || secNum === '' || String(secNum) === '-1') {
                    return 'Todas las secciones (curso completo)';
                }
                return mapaSecciones[String(secNum)] || ('Sección ' + secNum);
            }

            function setCollapsiblePanelOpen(panel, toggle, open) {
                if (!panel) {
                    return;
                }
                if (open) {
                    panel.classList.add('is-open');
                } else {
                    panel.classList.remove('is-open');
                }
                if (toggle) {
                    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
                }
            }

            function setAdminPanelOpen(open) {
                setCollapsiblePanelOpen(adminPanel, adminToggle, open);
                setCollapsiblePanelOpen(notesPanel, notesToggle, open);
            }

            if (adminToggle && adminPanel) {
                adminToggle.addEventListener('click', function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    setCollapsiblePanelOpen(adminPanel, adminToggle, !adminPanel.classList.contains('is-open'));
                });
            }

            if (notesToggle && notesPanel) {
                notesToggle.addEventListener('click', function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    setCollapsiblePanelOpen(notesPanel, notesToggle, !notesPanel.classList.contains('is-open'));
                });
            }

            // ─────────── PANTALLA COMPLETA ───────────
            var isFullscreen = false;
            var previousBodyOverflow = '';
            var overlay = null;
            var placeholder = document.createElement('span');
            placeholder.id = 'tutor-ia-placeholder';
            placeholder.style.display = 'none';
            if (container && container.parentNode) {
                container.parentNode.insertBefore(placeholder, container);
            }

            function setFullscreen(expand) {
                if (!container || expand === isFullscreen) {
                    return;
                }
                isFullscreen = expand;

                if (expand) {
                    if (!overlay) {
                        overlay = document.createElement('div');
                        overlay.id = 'tutor-ia-fullscreen-overlay';
                        overlay.className = 'tutor-ia-fullscreen-overlay';
                    }
                    document.body.appendChild(overlay);
                    overlay.appendChild(container);
                    container.classList.add('is-fullscreen');
                    previousBodyOverflow = document.body.style.overflow;
                    document.body.style.overflow = 'hidden';

                    setAdminPanelOpen(true);
                    if (fullscreenBtn) {
                        fullscreenBtn.setAttribute('aria-expanded', 'true');
                        fullscreenBtn.setAttribute('title', 'Salir de pantalla completa');
                        fullscreenBtn.setAttribute('aria-label', 'Salir de pantalla completa');
                        fullscreenBtn.innerHTML = '<i class="fa fa-compress"></i><span class="tutor-ia-fullscreen-label">Contraer</span>';
                    }
                    if (input) {
                        input.focus();
                    }
                } else {
                    container.classList.remove('is-fullscreen');
                    if (placeholder.parentNode) {
                        placeholder.parentNode.insertBefore(container, placeholder);
                    }
                    if (overlay && overlay.parentNode) {
                        overlay.parentNode.removeChild(overlay);
                    }
                    document.body.style.overflow = previousBodyOverflow;

                    setAdminPanelOpen(false);
                    if (fullscreenBtn) {
                        fullscreenBtn.setAttribute('aria-expanded', 'false');
                        fullscreenBtn.setAttribute('title', 'Expandir a pantalla completa');
                        fullscreenBtn.setAttribute('aria-label', 'Expandir a pantalla completa');
                        fullscreenBtn.innerHTML = '<i class="fa fa-expand"></i><span class="tutor-ia-fullscreen-label">Expandir</span>';
                    }
                }

                if (messages) {
                    messages.scrollTop = messages.scrollHeight;
                }
            }

            if (fullscreenBtn) {
                fullscreenBtn.addEventListener('click', function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    setFullscreen(!isFullscreen);
                });
            }

            document.addEventListener('keydown', function(e) {
                if (e.key === 'Escape' && isFullscreen) {
                    setFullscreen(false);
                }
            });

            // ─────────── CHAT, MARKDOWN E HISTORIAL ───────────
            var STORAGE_KEY = 'tutor_ia_chats_' + courseId + '_' + userId;
            var MAX_CONVERSACIONES = 15;
            var historial = [];
            var mensajesUI = [];
            var conversacionActualId = null;
            var conversaciones = cargarHistorialGuardado();
            var isSending = false;
            var thinkingBubble = null;

            function cargarHistorialGuardado() {
                try {
                    var raw = window.localStorage.getItem(STORAGE_KEY);
                    var parsed = raw ? JSON.parse(raw) : [];
                    return Array.isArray(parsed) ? parsed : [];
                } catch (e) {
                    return [];
                }
            }

            function persistirHistorial() {
                try {
                    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(conversaciones));
                } catch (e) {
                    // Ignorar si localStorage no está disponible
                }
            }

            function escapeHtml(str) {
                return String(str)
                    .replace(/&/g, '&amp;')
                    .replace(/</g, '&lt;')
                    .replace(/>/g, '&gt;')
                    .replace(/"/g, '&quot;')
                    .replace(/'/g, '&#39;');
            }

            function formatInlineMarkdown(safeText) {
                return safeText
                    .replace(/`([^`]+)`/g, '<code>$1</code>')
                    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
                    .replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');
            }

            function formatMessageText(text) {
                var safe = escapeHtml(text || '').replace(/\r\n/g, '\n');
                var lines = safe.split('\n');
                var htmlParts = [];
                var listType = null;
                var paragraphLines = [];

                function flushParagraph() {
                    if (paragraphLines.length) {
                        htmlParts.push('<p>' + formatInlineMarkdown(paragraphLines.join('<br>')) + '</p>');
                        paragraphLines = [];
                    }
                }

                function closeList() {
                    if (listType) {
                        htmlParts.push('</' + listType + '>');
                        listType = null;
                    }
                }

                lines.forEach(function(line) {
                    var trimmed = line.trim();
                    var headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
                    var ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
                    var olMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);

                    if (!trimmed) {
                        flushParagraph();
                        closeList();
                        return;
                    }

                    if (headingMatch) {
                        flushParagraph();
                        closeList();
                        var tag = headingMatch[1].length <= 2 ? 'h3' : 'h4';
                        htmlParts.push('<' + tag + '>' + formatInlineMarkdown(headingMatch[2]) + '</' + tag + '>');
                        return;
                    }

                    if (ulMatch) {
                        flushParagraph();
                        if (listType !== 'ul') {
                            closeList();
                            listType = 'ul';
                            htmlParts.push('<ul>');
                        }
                        htmlParts.push('<li>' + formatInlineMarkdown(ulMatch[1]) + '</li>');
                        return;
                    }

                    if (olMatch) {
                        flushParagraph();
                        if (listType !== 'ol') {
                            closeList();
                            listType = 'ol';
                            htmlParts.push('<ol>');
                        }
                        htmlParts.push('<li>' + formatInlineMarkdown(olMatch[1]) + '</li>');
                        return;
                    }

                    closeList();
                    paragraphLines.push(trimmed);
                });

                flushParagraph();
                closeList();

                return htmlParts.join('') || '<p></p>';
            }

            function appendMessageElement(role, text, fuentes) {
                var div = document.createElement('div');
                div.className = 'tutor-ia-msg tutor-ia-' + role;
                var html = '<strong>' + (role === 'user' ? 'Tú' : 'Tutor IA') + ':</strong>' +
                    '<div class="tutor-ia-msg-body">' + formatMessageText(text) + '</div>';

                if (role === 'tutor' && Array.isArray(fuentes) && fuentes.length) {
                    var fuentesUnicas = [];
                    var clavesVistas = {};
                    fuentes.forEach(function(f) {
                        if (f && f.documento) {
                            var origen = f.origen === 'estudiante' ? 'estudiante' : 'docente';
                            var clave = origen + '::' + f.documento;
                            if (!clavesVistas[clave]) {
                                clavesVistas[clave] = true;
                                fuentesUnicas.push({ documento: f.documento, origen: origen });
                            }
                        }
                    });
                    if (fuentesUnicas.length) {
                        html += '<div class="tutor-ia-sources">';
                        fuentesUnicas.forEach(function(fuenteItem) {
                            var esApunte = fuenteItem.origen === 'estudiante';
                            var prefijo = esApunte ? 'Tu apunte: ' : '';
                            var icono = esApunte ? 'fa-pencil' : 'fa-file-text-o';
                            html += '<span class="tutor-ia-source-badge' + (esApunte ? ' is-note' : '') + '">' +
                                '<i class="fa ' + icono + '"></i> ' +
                                escapeHtml(prefijo + fuenteItem.documento) + '</span>';
                        });
                        html += '</div>';
                    }
                }

                div.innerHTML = html;
                messages.appendChild(div);
                messages.scrollTop = messages.scrollHeight;
            }

            function addMessage(role, text, fuentes) {
                appendMessageElement(role, text, fuentes);
                mensajesUI.push({
                    role: role,
                    text: text,
                    fuentes: fuentes || []
                });
            }

            function showThinkingBubble() {
                hideThinkingBubble();
                thinkingBubble = document.createElement('div');
                thinkingBubble.className = 'tutor-ia-msg tutor-ia-tutor tutor-ia-thinking-bubble';
                thinkingBubble.innerHTML =
                    '<strong>Tutor IA:</strong>' +
                    '<div class="tutor-ia-thinking-row">' +
                        '<span class="tutor-ia-typing-dots"><span></span><span></span><span></span></span>' +
                        '<span>Consultando el material y redactando respuesta...</span>' +
                    '</div>';
                messages.appendChild(thinkingBubble);
                messages.scrollTop = messages.scrollHeight;
            }

            function hideThinkingBubble() {
                if (thinkingBubble && thinkingBubble.parentNode) {
                    thinkingBubble.parentNode.removeChild(thinkingBubble);
                }
                thinkingBubble = null;
            }

            function setSendingState(sending) {
                isSending = sending;
                if (sendBtn) {
                    sendBtn.disabled = sending;
                }
                quickButtons.forEach(function(btn) {
                    btn.disabled = sending;
                });
                if (status) {
                    status.textContent = sending ? 'El tutor está trabajando en tu respuesta...' : '';
                }
            }

            function renderChatActual() {
                if (!messages) {
                    return;
                }
                messages.innerHTML =
                    '<div class="tutor-ia-welcome">' +
                        '<i class="fa fa-hand-paper-o"></i> ¡Hola! Soy tu tutor académico. Pregúntame sobre el material de la unidad.' +
                    '</div>';
                mensajesUI.forEach(function(m) {
                    appendMessageElement(m.role, m.text, m.fuentes);
                });
                messages.scrollTop = messages.scrollHeight;
            }

            function guardarConversacionActual() {
                if (!mensajesUI.length) {
                    return;
                }
                var primerUsuario = mensajesUI.find(function(m) {
                    return m.role === 'user';
                });
                var tituloBase = primerUsuario ? primerUsuario.text : 'Conversación';
                var titulo = tituloBase.length > 46 ? tituloBase.slice(0, 46) + '...' : tituloBase;

                if (!conversacionActualId) {
                    conversacionActualId = 'chat_' + Date.now();
                }

                var registro = {
                    id: conversacionActualId,
                    title: titulo,
                    updatedAt: Date.now(),
                    seccionId: obtenerSeccionSeleccionada(),
                    messages: mensajesUI.slice(),
                    apiHistory: historial.slice(-12)
                };

                conversaciones = conversaciones.filter(function(c) {
                    return c.id !== conversacionActualId;
                });
                conversaciones.unshift(registro);
                if (conversaciones.length > MAX_CONVERSACIONES) {
                    conversaciones = conversaciones.slice(0, MAX_CONVERSACIONES);
                }

                persistirHistorial();
                renderHistorialLista();
            }

            function renderHistorialLista() {
                if (!historyList) {
                    return;
                }
                historyList.innerHTML = '';

                if (!conversaciones.length) {
                    historyList.innerHTML = '<li class="tutor-ia-empty">Aún no hay conversaciones guardadas.</li>';
                    return;
                }

                conversaciones.forEach(function(conv) {
                    var li = document.createElement('li');
                    li.className = 'tutor-ia-history-item' + (conv.id === conversacionActualId ? ' is-active' : '');

                    var fechaStr = new Date(conv.updatedAt).toLocaleString([], {
                        day: '2-digit',
                        month: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit'
                    });
                    var count = Array.isArray(conv.messages) ? conv.messages.length : 0;

                    var openBtn = document.createElement('button');
                    openBtn.type = 'button';
                    openBtn.className = 'tutor-ia-history-open';
                    openBtn.innerHTML =
                        '<span class="tutor-ia-history-title">' + escapeHtml(conv.title) + '</span>' +
                        '<span class="tutor-ia-history-meta">' + fechaStr + ' · ' + count + ' msgs</span>';
                    openBtn.addEventListener('click', function() {
                        if (isSending) {
                            return;
                        }
                        if (mensajesUI.length && conversacionActualId !== conv.id) {
                            guardarConversacionActual();
                        }
                        conversacionActualId = conv.id;
                        mensajesUI = (conv.messages || []).slice();
                        historial = (conv.apiHistory || []).slice();
                        if (sectionFilter) {
                            var targetVal = (conv.seccionId === null || typeof conv.seccionId === 'undefined')
                                ? ''
                                : String(conv.seccionId);
                            var hasOption = Array.prototype.some.call(sectionFilter.options, function(opt) {
                                return opt.value === targetVal;
                            });
                            if (hasOption) {
                                sectionFilter.value = targetVal;
                            }
                        }
                        renderChatActual();
                        renderHistorialLista();
                    });

                    var delBtn = document.createElement('button');
                    delBtn.type = 'button';
                    delBtn.className = 'tutor-ia-history-del';
                    delBtn.title = 'Eliminar del historial';
                    delBtn.setAttribute('aria-label', 'Eliminar conversación del historial');
                    delBtn.innerHTML = '<i class="fa fa-times"></i>';
                    delBtn.addEventListener('click', function(e) {
                        e.stopPropagation();
                        conversaciones = conversaciones.filter(function(c) {
                            return c.id !== conv.id;
                        });
                        if (conversacionActualId === conv.id) {
                            conversacionActualId = null;
                            mensajesUI = [];
                            historial = [];
                            renderChatActual();
                        }
                        persistirHistorial();
                        renderHistorialLista();
                    });

                    li.appendChild(openBtn);
                    li.appendChild(delBtn);
                    historyList.appendChild(li);
                });
            }

            function iniciarNuevoTema() {
                if (isSending) {
                    return;
                }
                guardarConversacionActual();
                conversacionActualId = 'chat_' + Date.now();
                mensajesUI = [];
                historial = [];
                renderChatActual();
                renderHistorialLista();
                if (input) {
                    input.focus();
                }
            }

            function limpiarChatActual() {
                if (isSending) {
                    return;
                }
                if (conversacionActualId) {
                    conversaciones = conversaciones.filter(function(c) {
                        return c.id !== conversacionActualId;
                    });
                    persistirHistorial();
                }
                conversacionActualId = null;
                mensajesUI = [];
                historial = [];
                renderChatActual();
                renderHistorialLista();
                if (input) {
                    input.focus();
                }
            }

            if (newChatBtn) {
                newChatBtn.addEventListener('click', function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    iniciarNuevoTema();
                });
            }

            if (clearChatBtn) {
                clearChatBtn.addEventListener('click', function(e) {
                    e.preventDefault();
                    e.stopPropagation();
                    limpiarChatActual();
                });
            }

            renderHistorialLista();

            async function enviarPregunta(pregunta, accion) {
                if (!pregunta.trim() || isSending) {
                    return;
                }
                setSendingState(true);

                var historialPrevio = historial.slice(-6);
                addMessage('user', pregunta);
                historial.push({ role: 'user', content: pregunta });
                input.value = '';
                showThinkingBubble();

                try {
                    var res = await fetch(API_URL + '/chat/', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                            pregunta: pregunta,
                            unidad_id: unidadId,
                            seccion_id: obtenerSeccionSeleccionada(),
                            usuario_id: String(userId),
                            es_docente: Boolean(esDocente),
                            accion: accion || null,
                            historial: historialPrevio
                        })
                    });
                    var data = await res.json();
                    if (!res.ok) {
                        throw new Error((data && data.detail) ? data.detail : 'Error del servidor');
                    }
                    var respuestaTexto = data.respuesta || 'Sin respuesta del servidor.';
                    hideThinkingBubble();
                    addMessage('tutor', respuestaTexto, data.fuentes);
                    historial.push({ role: 'assistant', content: respuestaTexto });
                    guardarConversacionActual();
                } catch (e) {
                    hideThinkingBubble();
                    addMessage('tutor', 'Error al conectar con el backend.');
                } finally {
                    hideThinkingBubble();
                    setSendingState(false);
                }
            }

            sendBtn.addEventListener('click', function() {
                enviarPregunta(input.value, null);
            });

            input.addEventListener('keydown', function(e) {
                if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    enviarPregunta(input.value, null);
                }
            });

            // ─────────── BOTONES RÁPIDOS ───────────
            quickButtons.forEach(function(btn) {
                btn.addEventListener('click', function() {
                    if (isSending) {
                        return;
                    }
                    var action = btn.dataset.action;
                    var temaEscrito = input ? input.value.trim() : '';
                    var hayConversacionPrevia = historial.length > 0;
                    var prompt = '';

                    if (temaEscrito) {
                        if (action === 'resumen') {
                            prompt = 'Hazme un resumen sobre: ' + temaEscrito;
                        } else if (action === 'cuestionario') {
                            prompt = 'Genera un cuestionario de 5 preguntas con respuestas sobre: ' + temaEscrito;
                        } else if (action === 'ideas') {
                            prompt = 'Extrae las ideas principales sobre: ' + temaEscrito;
                        }
                    } else if (hayConversacionPrevia) {
                        if (action === 'resumen') {
                            prompt = 'Hazme un resumen general sobre el tema que estamos abordando.';
                        } else if (action === 'cuestionario') {
                            prompt = 'Genera un cuestionario de 5 preguntas con respuestas sobre el tema que estamos abordando.';
                        } else if (action === 'ideas') {
                            prompt = 'Extrae las ideas principales sobre el tema que estamos abordando.';
                        }
                    } else {
                        var seccionActiva = obtenerSeccionSeleccionada();
                        var etiquetaAlcance = seccionActiva !== null
                            ? ('de la sección "' + obtenerNombreSeccion(seccionActiva) + '"')
                            : 'general de la unidad curricular';
                        if (action === 'resumen') {
                            prompt = 'Hazme un resumen general del material ' + etiquetaAlcance + '.';
                        } else if (action === 'cuestionario') {
                            prompt = 'Genera un cuestionario de 5 preguntas con respuestas sobre el material ' + etiquetaAlcance + '.';
                        } else if (action === 'ideas') {
                            prompt = 'Extrae las ideas principales del material ' + etiquetaAlcance + '.';
                        }
                    }

                    if (prompt) {
                        enviarPregunta(prompt, action);
                    }
                });
            });

            // ─────────── GESTIÓN DE DOCUMENTOS (DOCENTE Y APUNTES DE ESTUDIANTE) ───────────
            function inicializarPanelArchivos(cfg) {
                if (!cfg.formEl || !cfg.fileInputEl || !cfg.listEl) {
                    return;
                }
                var archivosActuales = 0;

                if (cfg.fileNameEl) {
                    cfg.fileInputEl.addEventListener('change', function() {
                        if (cfg.fileInputEl.files.length) {
                            cfg.fileNameEl.textContent = cfg.fileInputEl.files[0].name;
                            cfg.fileNameEl.style.color = '#1e40af';
                            cfg.fileNameEl.style.fontStyle = 'normal';
                        } else {
                            cfg.fileNameEl.textContent = 'Sin archivo seleccionado';
                            cfg.fileNameEl.style.color = '#6b7280';
                            cfg.fileNameEl.style.fontStyle = 'italic';
                        }
                    });
                }

                async function cargarLista() {
                    try {
                        var moodleListUrl = wwwroot + '/blocks/tutor_ia/list_files.php?courseid=' + unidadId + '&tipo=' + cfg.tipo;
                        var resMoodle = await fetch(moodleListUrl);
                        var filesMoodle = await resMoodle.json();
                        if (!Array.isArray(filesMoodle)) {
                            filesMoodle = [];
                        }

                        var backendListUrl = API_URL + '/documentos/?unidad_id=' + unidadId + '&rol_origen=' + cfg.tipo;
                        if (cfg.tipo === 'estudiante') {
                            backendListUrl += '&usuario_id=' + encodeURIComponent(String(userId));
                        }
                        var resBackend = await fetch(backendListUrl);
                        var docsBackend = await resBackend.json();
                        if (!Array.isArray(docsBackend)) {
                            docsBackend = [];
                        }

                        archivosActuales = filesMoodle.length;
                        cfg.listEl.innerHTML = '';

                        if (!filesMoodle.length) {
                            cfg.listEl.innerHTML = '<li class="tutor-ia-empty">' + escapeHtml(cfg.emptyText) + '</li>';
                            return;
                        }

                        filesMoodle.forEach(function(file) {
                            var backendDoc = docsBackend.find(function(d) {
                                return d.nombre && file.filename &&
                                    d.nombre.trim().toLowerCase() === file.filename.trim().toLowerCase();
                            }) || {};
                            var li = document.createElement('li');
                            li.className = 'tutor-ia-doc-item';
                            var fecha = file.timecreated ? new Date(file.timecreated * 1000).toLocaleDateString() : '—';
                            var secNum = (typeof backendDoc.seccion_id !== 'undefined' && backendDoc.seccion_id !== null)
                                ? backendDoc.seccion_id
                                : 0;
                            var nombreSec = obtenerNombreSeccion(secNum);
                            var sizeMb = file.filesize ? (file.filesize / (1024 * 1024)).toFixed(2) + ' MB' : '';
                            var metaAutor = cfg.tipo === 'docente'
                                ? ('Docente: ' + escapeHtml(backendDoc.docente_id || '—'))
                                : ('Tamaño: ' + (sizeMb || '—'));

                            var puedeEliminar = Boolean(file.es_propietario);
                            var botonEliminarHtml = puedeEliminar
                                ? ('<button type="button" class="tutor-ia-delete" data-id="' + (backendDoc.id || '') +
                                    '" data-fileid="' + file.fileid + '">Eliminar</button>')
                                : '<span class="tutor-ia-doc-meta">Solo el autor puede eliminar</span>';

                            li.innerHTML =
                                '<span class="tutor-ia-doc-name">' + escapeHtml(file.filename) + '</span>' +
                                '<span class="tutor-ia-doc-section-badge"><i class="fa fa-folder-open-o"></i> ' + escapeHtml(nombreSec) + '</span>' +
                                '<span class="tutor-ia-doc-meta">' + metaAutor +
                                ' · ' + fecha + ' · ' + (backendDoc.chunks || 0) + ' chunks</span>' +
                                '<div class="tutor-ia-doc-actions">' +
                                    '<a href="' + file.download_url + '" class="tutor-ia-download" target="_blank">' +
                                        '<i class="fa fa-download"></i> Descargar' +
                                    '</a>' +
                                    botonEliminarHtml +
                                '</div>';
                            cfg.listEl.appendChild(li);
                        });

                        cfg.listEl.querySelectorAll('.tutor-ia-delete').forEach(function(btn) {
                            btn.addEventListener('click', async function() {
                                if (!confirm(cfg.confirmDeleteText)) {
                                    return;
                                }

                                var backendId = btn.dataset.id;
                                var fileId = btn.dataset.fileid;
                                var borradoMoodleOk = false;
                                var borradoBackendOk = false;

                                btn.disabled = true;
                                btn.textContent = 'Eliminando...';

                                if (fileId) {
                                    try {
                                        var delMoodleUrl = wwwroot + '/blocks/tutor_ia/delete_file.php?fileid=' + fileId;
                                        var resMoodle = await fetch(delMoodleUrl, { method: 'POST' });
                                        var dataMoodle = await resMoodle.json();
                                        borradoMoodleOk = (dataMoodle.status === 'ok');
                                        if (!borradoMoodleOk && dataMoodle.message) {
                                            cfg.statusEl.textContent = dataMoodle.message;
                                            cfg.statusEl.style.color = '#b91c1c';
                                        }
                                    } catch (e) {
                                        console.warn('Error al borrar de Moodle:', e);
                                    }
                                }

                                if (backendId && borradoMoodleOk) {
                                    try {
                                        var delBackendUrl = API_URL + '/documentos/' + backendId +
                                            '?usuario_id=' + encodeURIComponent(String(userId)) +
                                            '&es_admin=' + (esAdmin ? 'true' : 'false');
                                        var resBackend = await fetch(delBackendUrl, { method: 'DELETE' });
                                        borradoBackendOk = resBackend.ok;
                                    } catch (e) {
                                        console.warn('Error al borrar del backend:', e);
                                    }
                                }

                                if (borradoMoodleOk && (borradoBackendOk || !backendId)) {
                                    cfg.statusEl.textContent = cfg.deletedOkText;
                                    cfg.statusEl.style.color = '#065f46';
                                } else if (borradoMoodleOk || borradoBackendOk) {
                                    cfg.statusEl.textContent = 'Documento eliminado parcialmente. Revisa la lista.';
                                    cfg.statusEl.style.color = '#92400e';
                                } else if (!cfg.statusEl.textContent) {
                                    cfg.statusEl.textContent = 'No se pudo eliminar el documento.';
                                    cfg.statusEl.style.color = '#b91c1c';
                                }

                                cargarLista();
                            });
                        });

                    } catch (e) {
                        console.error('Error cargando documentos:', e);
                        cfg.listEl.innerHTML = '<li class="tutor-ia-empty">Error al cargar documentos.</li>';
                    }
                }

                cfg.formEl.addEventListener('submit', async function(e) {
                    e.preventDefault();
                    if (!cfg.fileInputEl.files.length) {
                        return;
                    }

                    var archivo = cfg.fileInputEl.files[0];
                    if (cfg.maxFiles && archivosActuales >= cfg.maxFiles) {
                        cfg.statusEl.textContent = 'Solo puedes tener ' + cfg.maxFiles + ' archivo PDF en este curso. Elimina el actual para subir otro.';
                        cfg.statusEl.style.color = '#b91c1c';
                        return;
                    }
                    if (cfg.maxBytes && archivo.size > cfg.maxBytes) {
                        cfg.statusEl.textContent = 'El archivo excede el límite permitido de 10 MB.';
                        cfg.statusEl.style.color = '#b91c1c';
                        return;
                    }

                    cfg.uploadBtnEl.disabled = true;
                    cfg.uploadBtnEl.textContent = 'Subiendo...';
                    cfg.statusEl.textContent = 'Procesando PDF (puede tardar unos segundos)...';
                    cfg.statusEl.style.color = '#6b7280';

                    var seccionDestino = cfg.sectionSelectEl ? parseInt(cfg.sectionSelectEl.value || '0', 10) : 0;
                    if (isNaN(seccionDestino)) {
                        seccionDestino = 0;
                    }

                    var formData = new FormData();
                    formData.append('file', archivo);

                    try {
                        var uploadUrl = wwwroot + '/blocks/tutor_ia/upload.php?courseid=' + unidadId +
                            '&section=' + seccionDestino + '&tipo=' + cfg.tipo;
                        var res = await fetch(uploadUrl, {
                            method: 'POST',
                            body: formData
                        });
                        var data = await res.json();

                        if (data.status === 'ok') {
                            var backendMsg = data.backend && data.backend.mensaje ? data.backend.mensaje : 'Documento procesado.';
                            var extraCurso = data.course_resource_created ? ' (Publicado en el curso)' : '';
                            cfg.statusEl.textContent = 'Listo: ' + backendMsg + extraCurso;
                            cfg.statusEl.style.color = '#065f46';
                            cfg.fileInputEl.value = '';
                            if (cfg.fileNameEl) {
                                cfg.fileNameEl.textContent = 'Sin archivo seleccionado';
                                cfg.fileNameEl.style.color = '#6b7280';
                                cfg.fileNameEl.style.fontStyle = 'italic';
                            }
                            cargarLista();
                        } else {
                            cfg.statusEl.textContent = 'No se pudo subir: ' + (data.message || 'Error al subir.');
                            cfg.statusEl.style.color = '#b91c1c';
                        }
                    } catch (err) {
                        console.error('Error al subir:', err);
                        cfg.statusEl.textContent = 'Error al subir el PDF.';
                        cfg.statusEl.style.color = '#b91c1c';
                    } finally {
                        cfg.uploadBtnEl.disabled = false;
                        cfg.uploadBtnEl.textContent = cfg.uploadBtnText;
                    }
                });

                cargarLista();
            }

            if (esDocente) {
                inicializarPanelArchivos({
                    tipo: 'docente',
                    formEl: document.getElementById('tutor-ia-upload-form'),
                    sectionSelectEl: document.getElementById('tutor-ia-upload-section'),
                    fileInputEl: document.getElementById('tutor-ia-file'),
                    fileNameEl: document.getElementById('tutor-ia-file-name'),
                    uploadBtnEl: document.getElementById('tutor-ia-upload-btn'),
                    statusEl: document.getElementById('tutor-ia-upload-status'),
                    listEl: document.getElementById('tutor-ia-doc-list'),
                    maxFiles: 0,
                    maxBytes: 0,
                    emptyText: 'No hay documentos cargados.',
                    uploadBtnText: 'Subir',
                    confirmDeleteText: '¿Eliminar este documento del curso y del tutor?',
                    deletedOkText: 'Documento eliminado del curso y del tutor.'
                });
            } else {
                inicializarPanelArchivos({
                    tipo: 'estudiante',
                    formEl: document.getElementById('tutor-ia-notes-form'),
                    sectionSelectEl: document.getElementById('tutor-ia-notes-section'),
                    fileInputEl: document.getElementById('tutor-ia-notes-file'),
                    fileNameEl: document.getElementById('tutor-ia-notes-file-name'),
                    uploadBtnEl: document.getElementById('tutor-ia-notes-upload-btn'),
                    statusEl: document.getElementById('tutor-ia-notes-status'),
                    listEl: document.getElementById('tutor-ia-notes-list'),
                    maxFiles: 1,
                    maxBytes: 10 * 1024 * 1024,
                    emptyText: 'Aún no has subido apuntes personales.',
                    uploadBtnText: 'Subir apunte',
                    confirmDeleteText: '¿Eliminar tu PDF de apuntes?',
                    deletedOkText: 'Apunte eliminado correctamente.'
                });
            }
        }
    };
});