export const fps = 30;
export const sampleRate = 48000;
export const samplesPerFrame = sampleRate / fps;
export const dissolveFrames = 9;

const width = text => [...text].reduce((w,c) => w + (/\s/u.test(c) ? .35 : /[A-Z%]/u.test(c) ? .72 :
  /[a-z0-9]/u.test(c) ? .56 : /[\x00-\x7F−]/u.test(c) ? .42 : 1), 0);
export const textWidth = width;

export function wrapCaption(text, limit=15.3) {
  const lines = [];
  for (const explicit of text.split("\n")) {
    let line = "";
    for (const token of explicit.trim().match(/[A-Za-z0-9+−%.,:/_-]+|\s+|./gu) ?? []) {
      if (width(token) > limit && !/\s/u.test(token)) throw new Error("字幕词组过长：" + token);
      if (line && width(line + token) > limit) {
        lines.push(line.trimEnd());
        line = token.trimStart();
      } else if (line || !/\s/u.test(token)) {
        line += token;
      }
    }
    if (line.trim()) lines.push(line.trim());
  }
  if (!lines.length || lines.length > 2) throw new Error("每句字幕最多两行，请拆分口播：" + text);
  return lines.join("\n");
}

const secondsToFrames = s => Math.ceil(s * fps);
export const minimumStableFrames = s => s.kind === "open" ? secondsToFrames(2.6) :
  s.kind === "market" ? secondsToFrames(3 + s.indices.length) : secondsToFrames(6);

export function planTimeline(scenes, clipLengths) {
  const expected = scenes.reduce((count,s) => count+s.beats.length, 0);
  if (expected !== clipLengths.length) throw new Error("声轨数量和稿件不一致。");
  let clip = 0, cursor = 0;
  const shots = scenes.map((s,i) => {
    const fade = i === 0 ? 0 : dissolveFrames;
    // Keep the topic and details on the same card. No short bumper is inserted.
    const lead = i === 0 ? 1 : s.kind === "market" ? 14 : 17;
    const stable = minimumStableFrames(s);
    let local = lead;
    const cues = s.beats.map(([, text], j) => {
      const caption = wrapCaption(text);
      const samples = clipLengths[clip];
      if (!Number.isInteger(samples) || samples <= 0) throw new Error("无效音频时长：" + s.id);
      const isLast = j === s.beats.length - 1;
      const gap = isLast ? 12 : 4;
      const audible = Math.ceil(samples / samplesPerFrame);
      const reading = Math.max(secondsToFrames(1.4), secondsToFrames(width(caption) / 10.5 + .15));
      const duration = Math.max(audible + gap, reading);
      const cue = { clip:clip++, start:cursor + local, end:cursor + local + duration, caption, samples };
      local += duration;
      return cue;
    });
    if (!cues.length) throw new Error("场景没有口播：" + s.id);
    const frames = Math.max(local, fade + stable);
    cues.at(-1).end = cursor + frames;
    const shot = { id:s.id, kind:s.kind, start:cursor, end:cursor+frames, frames, fade, stableFrames:frames-fade, cues };
    cursor += frames;
    return shot;
  });
  return { fps, sampleRate, frames:cursor, shots };
}

export function assemblePcm(timeline, clips) {
  const out = Buffer.alloc(timeline.frames * samplesPerFrame * 2);
  for (const shot of timeline.shots) {
    for (const cue of shot.cues) {
      const clip = clips[cue.clip];
      if (clip.length !== cue.samples * 2) throw new Error("音频帧数与时间轴不一致。");
      clip.copy(out, cue.start * samplesPerFrame * 2);
    }
  }
  return out;
}
