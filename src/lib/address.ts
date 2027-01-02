// The address of each screen, so that going back, reloading and sharing a link work.
/** «Mi día», what you see when you come in. Signed out, the landing page. */
export const DAY = '/'
export const TEAM = '/equipo'
export const PEOPLE = '/personas'
export const MESSAGES = '/mensajes'
/** The landing page, also for who is signed in. */
export const LANDING = '/portada'
/** Signing in, with an account or with an invitation, and the first steps of who opens the office. */
export const ENTER = '/entrar'
export const JOIN = '/invitacion'
export const START = '/empezar'
export const channelPath = (id: string) => '/c/' + id
export const channelIn = (path: string) => /^\/c\/([\w-]+)$/.exec(path)?.[1]
