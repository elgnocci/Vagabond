// Dictado del visor. start() debe llamarse directo desde el clic, sin await antes.
export function createVoice(dictation) {
  let denied = false;
  let listening = false;
  return {
    get available() { return Boolean(dictation) && !denied; },
    get listening() { return listening; },
    start({ onPartial, onFinal, onState, onDenied }) {
      if (!dictation || denied) return;
      dictation.onPartial?.(({ text }) => onPartial(text));
      dictation.onFinal?.(({ text }) => onFinal(text));
      dictation.onState?.(({ state, reason }) => {
        listening = state === 'listening';
        onState(state, reason);
      });
      dictation.start().catch((e) => {
        listening = false;
        onState('idle', e?.code);
        if (e?.code === 'not_granted') {
          denied = true;
          onDenied?.();
        }
      });
    },
    async stop() {
      try { await dictation?.stop(); } catch { /* ya estaba detenido */ }
      listening = false;
    },
  };
}
