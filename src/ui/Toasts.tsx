// Short notices that go away by themselves. They are shown with `toast` from Sonner.
import { Toaster } from 'sonner'

export const Toasts = () => (
  <Toaster position="top-right" containerAriaLabel="Avisos" closeButton={false} visibleToasts={3} expand duration={8000} className="on-page" toastOptions={{ unstyled: true, classNames: {
    toast: 'flex w-full items-center gap-3 rounded-xl border border-line bg-surface p-3.5 text-ink shadow-pop',
    content: 'min-w-0 flex-1', title: 'font-semibold wrap-anywhere', description: 'line-clamp-2 text-sm text-dim wrap-anywhere',
    cancelButton: 'min-h-9 shrink-0 rounded-md px-3 text-sm font-semibold text-dim hover:bg-hover hover:text-ink pointer-coarse:min-h-11',
    actionButton: 'min-h-9 shrink-0 rounded-md bg-raised px-3.5 text-sm font-semibold hover:bg-high pointer-coarse:min-h-11',
  } }} />
)
