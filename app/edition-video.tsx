import React, { useEffect, useState } from "react";
import { editionVideoAssets, type EditionIdentity, type EditionVideo } from "../lib/edition-video";

export type LoadEditionVideo = (edition: EditionIdentity, signal: AbortSignal) => Promise<EditionVideo | null>;

const runtime = (seconds: number) =>
  Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");

function VideoCard({ entry }: { entry: EditionVideo }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState(false);
  const { videoUrl, posterUrl } = editionVideoAssets(entry);
  return (
    <section id="issue-video" className="issue-video" aria-label="本期视频晨报">
      <details onToggle={event => setOpen(event.currentTarget.open)}>
        <summary className="issue-video-summary">
          <img src={posterUrl} alt="" width={48} height={72} loading="lazy" decoding="async" />
          <span className="issue-video-label">
            <span className="issue-video-kicker">视频晨报 <span aria-hidden="true">·</span> <time dateTime={entry.date}>{entry.date}</time></span>
            <strong>{entry.title}</strong>
            <span className="issue-video-duration">{runtime(entry.durationSeconds)} · 竖屏字幕版</span>
          </span>
          <span className="issue-video-action" aria-hidden="true">
            <span className="issue-video-play">▶</span>
            <span className="issue-video-expand">展开播放</span>
            <span className="issue-video-collapse">收起</span>
          </span>
        </summary>
        {open && <div className="issue-video-body">
          {!error && <video
            controls
            playsInline
            preload="none"
            poster={posterUrl}
            src={videoUrl}
            width={1080}
            height={1920}
            aria-label={entry.date + " 视频晨报：" + entry.title}
            onError={() => setError(true)}
          />}
          {error && <p role="status">内嵌播放暂不可用，可打开成片链接。</p>}
          <a href={videoUrl} target="_blank" rel="noopener noreferrer">打开 MP4</a>
        </div>}
      </details>
    </section>
  );
}

export function EditionVideoPanel({ edition, loadVideo }: { edition: EditionIdentity | null; loadVideo?: LoadEditionVideo }) {
  const [entry, setEntry] = useState<EditionVideo | null>(null);

  useEffect(() => {
    if (!edition || !loadVideo) return;
    const controller = new AbortController();
    void loadVideo(edition, controller.signal).then(value => {
      if (!controller.signal.aborted) setEntry(value);
      // A transient media request failure must not disrupt the edition text or a player already on screen.
    }, () => {});
    return () => controller.abort();
  }, [edition, loadVideo]);

  if (!entry || entry.date !== edition?.date || entry.editionAsOf !== edition.asOf) return null;
  return <VideoCard key={entry.date + ":" + entry.videoSha256} entry={entry} />;
}
