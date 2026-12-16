# Andy · Etapa 1b: bento + chat (anexo al plan de la etapa 1)

Origen: prueba real de la etapa 1 (16-12-2026). Pedidos: estilo «bento» (eligió la muestra **B · Andy al centro**), dos pantallas separadas (tablero y chat), barra de pestañas abajo, chat «todo en un lugar».

## Tareas

- **15 · core:** `doneToday(items, now)` (cuenta `doneAt` y `lastDoneAt` de hoy; `complete` de un repetido deja `lastDoneAt`); `validateAiBoard` usa títulos fijos por tipo (salvo proyecto) y quita «tranquilo» si hay otra tarjeta con ítems; `js/core/search.js` (`searchItems(items, query)` por palabras sin tildes, con puntaje); `js/core/chat.js` (`cleanChatAction(action, items, now)` valida lo que propone la IA: capturar, posponer, hecho, archivar, fecha, ninguna; `needsConfirm` si cambia una fecha puesta por el usuario). Tests de todo.
- **16 · platform:** `ai.chatTurn({message, history, candidates, today})` → `{reply, action, cites}|null` (nivel `default`, `quick` en ahorro); prompt en `prompts.js`; el chat se guarda en la colección `chat/{id}` (últimos 60 se muestran).
- **17 · ui:** pestañas Tablero / Andy / Agenda (`#tablero`, `#andy`, `#agenda`) y engranaje de Ajustes. Tablero bento B: mosaico alto de Andy (ánimo + saludo), fecha, próximo evento, «Lo principal» en bloque morado, contadores (vencidos, revisar, hechas hoy), proyecto y recordatorios como mosaicos anchos; de noche, los vencidos con Mañana / Otro día / Ya no importa.
- **18 · ui chat:** historial, burbujas con citas tocables, botones Deshacer / Sí-No para confirmar, sugerencias rápidas («¿Qué tengo hoy?», «Resumen de la semana», «Ideas sueltas»), barra con texto, voz y foto. Sin IA: todo se guarda como captura y las preguntas se responden con búsqueda por palabras.
- **19:** recorrido con Claude simulado, publicar, commit.
