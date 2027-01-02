// The address of each screen, so that going back, reloading and sharing a link work.
/** «Mi día», what you see when you come in. */
export const DAY = '/'
export const TEAM = '/equipo'
export const PEOPLE = '/personas'
export const DECISIONS = '/decisiones'
export const MESSAGES = '/mensajes'
export const channelPath = (id: string) => '/c/' + id
export const channelIn = (path: string) => /^\/c\/([\w-]+)$/.exec(path)?.[1]
