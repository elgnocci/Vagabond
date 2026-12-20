# Andy · Etapa 1c

Decidido en conversación el 2026-12-17 al 20. Orden de trabajo:

1. **Chat con imágenes**: clip abre galería o cámara (sin `capture`), hasta 3 fotos con vista previa y ✕, texto opcional. Andy ve las fotos (`chatTurn` con `images`) y responde o anota. Sin Claude, la foto se guarda y se ordena después.
2. **Lista del día** (`core/daylist.js`, doc `settings/daylist`): la arma el usuario (ficha «Para hoy», panel «Armar mi lista», o chat «hoy tengo que…» → acción `hoy`). Máximo 5, orden 1–5 con ↑↓, mínimo 3. Lo no hecho pasa solo al día siguiente, arriba y marcado «De ayer»; si se juntan más de 5 se pide quitar. Racha de días con 3+; el fin de semana es opcional y no corta. Aviso en el chat a las 08:00, solo días hábiles, una vez, si la lista está vacía.
3. **Ficha de cada cosa** (`ui/detail.js`): versión de Andy y lo que dijo el usuario, ambas editables (lo original con confirmación); tipo, fecha y área de un toque; ⭐ y «Para hoy». Las correcciones de tipo/área/fecha se guardan como ejemplos (máx. 20) y van en el prompt de clasificación.
4. **Biblioteca** (4ª pestaña): destacadas, áreas, proyectos, ideas, notas y archivado con «Reactivar»; búsqueda que incluye lo archivado.
5. **Resurge**: una ⭐ por día, sin repetir antes de 7 días. **Ajustes**: mosaicos que se pueden apagar y «Copiar respaldo» (JSON al portapapeles, o texto seleccionable si está bloqueado).
6. **Mensajes de Andy**: mensaje del momento en la misma consulta del tablero; una sugerencia al día con «Sí / Ahora no» (unir repetidos, archivar tareas sin fecha sin tocar en 3 semanas; nunca ideas ni notas); cierre del domingo en la noche, calculado sin IA.
7. **Widget Android**: artefacto aparte con la lista del día, «Abrir Andy» y captura.
