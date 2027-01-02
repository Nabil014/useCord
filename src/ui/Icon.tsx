// Decorative line icons, from Lucide: the button around them carries the name.
import {
  ArrowLeft, ArrowRight, ArrowUp, Bell, BellOff, Captions, ChartNoAxesColumn, Check, ChevronDown, CircleQuestionMark, Hand, Megaphone, OctagonAlert, Sun, Clock, Code, Eye, EyeOff,
  ClipboardCheck, FileText, FolderPlus, Forward, Hash, HeadphoneOff, Headphones, List, ListOrdered, Lock, LogOut, Maximize, Menu, MessageCircle,
  Mic, MicOff, MonitorUp, Music, Pencil, Phone, PhoneOff, Pin, Plus, Presentation, Reply, Search, Settings, Shuffle, Smile,
  Sparkles, SquareKanban, NotebookPen, Vote, LayoutGrid, ListChecks, LayoutTemplate, TextQuote, Trash2, Upload, UserRound, UsersRound, Video, VideoOff, Volume2, VolumeX, X,
  type LucideProps,
} from 'lucide-react'

/** Lucide has no speaker with a plus. */
const AddVoice = ({ size, ...props }: LucideProps) => (
  <svg {...props} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M11 5 6.5 9H3v6h3.5L11 19zM18 9v6M15 12h6" />
  </svg>
)

const icons = {
  bell: Bell, bellOff: BellOff, code: Code, bullet: List, number: ListOrdered, quote: TextQuote, chat: MessageCircle, hash: Hash,
  voice: Volume2, voiceOff: VolumeX, camOff: VideoOff, user: UserRound, mic: Mic, micOff: MicOff, cam: Video, screen: MonitorUp,
  plus: Plus, users: UsersRound, send: ArrowUp, full: Maximize, close: X, menu: Menu, leave: LogOut, file: FileText, report: ClipboardCheck,
  right: ArrowRight, left: ArrowLeft, down: ChevronDown, transcript: Captions, search: Search, reply: Reply, forward: Forward,
  smile: Smile, spark: Sparkles, phone: Phone, board: Music, draw: Presentation, bars: ChartNoAxesColumn, folder: FolderPlus,
  settings: Settings, lock: Lock, headphones: Headphones, deaf: HeadphoneOff, eye: Eye, eyeOff: EyeOff, shuffle: Shuffle,
  trash: Trash2, upload: Upload, check: Check, pin: Pin, edit: Pencil, clock: Clock, hang: PhoneOff, sun: Sun, hand: Hand, news: Megaphone, question: CircleQuestionMark,
  blocked: OctagonAlert, cards: SquareKanban, notes: NotebookPen, poll: Vote, tools: LayoutGrid, decided: ListChecks, template: LayoutTemplate, addVoice: AddVoice,
}
export type IconName = keyof typeof icons

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  const Drawing = icons[name]
  return <Drawing aria-hidden="true" size={size} className={className} />
}

/** The logo's drawing alone, in the color of the text around it. */
export function Mark({ size = 28 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 48 48" fill="none">
      <path d="M12 12v12a12 12 0 0 0 24 0v-3" stroke="currentColor" strokeWidth="7" strokeLinecap="round" />
      <circle cx="36" cy="11.5" r="4.2" fill="currentColor" />
    </svg>
  )
}

export function Logo({ size = 40 }: { size?: number }) {
  return <span className="logo" style={{ width: size, height: size }}><Mark size={size * .6} /></span>
}
