// The sound and the picture that arrive from the room.
import type { LocalTrack, RemoteTrack } from 'livekit-client'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'

export function Media({ track, muted, className }: { track: LocalTrack | RemoteTrack; muted?: boolean; className?: string }) {
  const ref = useRef<HTMLMediaElement>(null)
  useEffect(() => {
    const el = ref.current!
    track.attach(el)
    return () => { track.detach(el) }
  }, [track])
  return track.kind === 'audio' ? <audio ref={ref as React.RefObject<HTMLAudioElement>} autoPlay />
    : <video ref={ref as React.RefObject<HTMLVideoElement>} className={className} autoPlay playsInline muted={muted} />
}

/** What is really being sent or received, not what was asked for. */
function Stats({ track }: { track: LocalTrack | RemoteTrack }) {
  const [text, setText] = useState('')
  useEffect(() => {
    let last: { bytes: number; at: number } | null = null
    const timer = setInterval(async () => {
      const report = await track.getRTCStatsReport()
      if (!report) return
      let best: RTCOutboundRtpStreamStats & RTCInboundRtpStreamStats | null = null, bytes = 0, at = 0
      for (const s of report.values()) {
        if ((s.type !== 'outbound-rtp' && s.type !== 'inbound-rtp') || s.kind !== 'video') continue
        bytes += s.bytesSent ?? s.bytesReceived ?? 0
        at = s.timestamp
        if (s.frameHeight && (!best || s.frameHeight > best.frameHeight!)) best = s
      }
      const rate = last && at > last.at ? ((bytes - last.bytes) * 8) / (at - last.at) / 1000 : null
      last = { bytes, at }
      if (best && rate !== null) setText(`${best.frameWidth}×${best.frameHeight} · ${Math.round(best.framesPerSecond ?? 0)} fps · ${Math.max(0, rate).toFixed(1)} Mbps`)
    }, 2000)
    return () => clearInterval(timer)
  }, [track])
  return text && <span className="absolute top-2.5 right-2.5 rounded-md bg-rail px-3 py-1 text-xs font-semibold text-ink tabular-nums">{text}</span>
}

/** The shared screen, with the shape of what is shared: a window can have any, and change it while it is shared. */
export function Screen({ track, children }: { track: LocalTrack | RemoteTrack | undefined; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [ratio, setRatio] = useState(16 / 9)
  useEffect(() => {
    const video = box.current!.querySelector('video')
    if (!video) return
    const fit = () => { if (video.videoWidth && video.videoHeight) setRatio(video.videoWidth / video.videoHeight) }
    fit()
    video.addEventListener('resize', fit)
    return () => video.removeEventListener('resize', fit)
  }, [track])
  return (
    <div className="screen" ref={box} style={{ '--ratio': ratio } as CSSProperties}>
      {track && <><Media track={track} muted /><Stats track={track} /></>}
      {children}
    </div>
  )
}
