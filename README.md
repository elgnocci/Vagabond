# Andy

Segundo cerebro personal con un asistente integrado: Andy, un perro mayordomo que arma el tablero del día, ordena lo que capturas y te recuerda qué hacer.

- **App (artifact):** https://claude.ai/artifact/M1HQsy5onheewMY5bQ9tVo (agregar `#demo` para ver datos de ejemplo)
- Especificación: https://claude.ai/artifact/Ci3su88gzUH7jyMTAGHqvm
- Muestras visuales: https://claude.ai/artifact/5XwoH5kArF2Be5LwsmEDLV
- Plan de la etapa 1: `docs/plans/2026-12-16-andy-etapa-1.md`

## Estructura

- `js/core/`: lógica pura (momentos del día, recordatorios, tablero, ánimo de Andy), con tests.
- `js/platform/`: conexión con el almacenamiento y con Claude dentro del artifact.
- `js/ui/`: interfaz.

## Tests

```
npm test
```
