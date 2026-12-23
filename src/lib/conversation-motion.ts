type Mode = "idle" | "listening" | "thinking" | "speaking";

function gesture(age: number, duration: number) {
  const phase = age / duration;
  if (phase <= 0 || phase >= 1) return 0;
  // A quick dip and a slower return, both with stationary endpoints.
  const fraction = phase < .36 ? phase / .36 : (1 - phase) / .64;
  return fraction * fraction * (3 - 2 * fraction);
}

export function createConversationMotion() {
  let mode: Mode | undefined;
  let enteredAt = 0;
  let nextNod = Infinity;
  let nodAt = -Infinity;
  let nodStrength = 0;
  let lastBeat = -Infinity;
  let direction = 1;
  let listeningNods = 0;

  return (time: number, nextMode: Mode, emphasized = false) => {
    if (nextMode !== mode) {
      mode = nextMode;
      enteredAt = time;
      if (mode === "listening") {
        nextNod = time + .62;
        listeningNods = 0;
      }
      if (mode === "thinking") direction *= -1;
    }

    if (mode === "listening" && time >= nextNod) {
      nodAt = time;
      nodStrength = listeningNods === 0 ? .085 : .061;
      listeningNods++;
      nextNod = time + (listeningNods % 2 ? 3.8 : 5.1);
    }
    if (mode === "speaking" && emphasized && time - lastBeat > .92 && time - nodAt > .66) {
      nodAt = time;
      nodStrength = .055;
      lastBeat = time;
    }

    const elapsed = time - enteredAt;
    const nod = gesture(time - nodAt, .53) * nodStrength;
    const glance = mode === "thinking" ? gesture(elapsed - .18, 1.54)
      : mode === "idle" ? gesture(elapsed - 5.8, 1.25) * .6 : 0;
    const attention = mode === "listening" ? .018 : 0;
    return {
      pitch: nod + glance * .037 - attention * .42,
      yaw: glance * .107 * direction,
      roll: glance * .024 * direction + attention,
      brow: nod * 2.3 + glance * .14,
    };
  };
}
