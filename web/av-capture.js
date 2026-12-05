// Each capture owns its stream and chunks. Only the explicit keep action saves media.
export function createAvCapture(makeRecorder = (stream, options) => new MediaRecorder(stream, options)) {
  let current = null;

  function releaseTracks(session) {
    const { stream } = session;
    session.stream = null;
    for (const track of stream?.getTracks() ?? []) track.stop();
  }

  function stop(keep = false) {
    const session = current;
    if (!session) return;
    current = null;
    session.keep = keep;
    if (session.recorder?.state === 'recording') session.recorder.stop();
    releaseTracks(session);
    session.state?.('idle');
  }

  async function start({ source, format, interval, keep, state, failed }) {
    if (current) return;
    const session = { stream: null, recorder: null, keep: false, state };
    current = session;
    state?.('starting');
    try {
      session.stream = await source();
      if (current !== session) return releaseTracks(session);
      const recorder = makeRecorder(session.stream, format?.());
      session.recorder = recorder;
      const chunks = [];
      recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
      recorder.onstop = async () => {
        releaseTracks(session);
        if (current === session) {
          current = null;
          state?.('idle');
        }
        if (!session.keep || !chunks.length) return;
        try {
          await keep(new Blob(chunks, { type: recorder.mimeType }));
        } catch (error) {
          failed?.(error);
        }
      };
      for (const track of session.stream.getTracks()) track.addEventListener('ended', () => { if (current === session) stop(); });
      recorder.start(interval);
      state?.('recording');
    } catch (error) {
      releaseTracks(session);
      if (current !== session) return;
      current = null;
      state?.('idle');
      failed?.(error);
    }
  }

  return { start, stop };
}
