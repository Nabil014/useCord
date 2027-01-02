// The address of each screen, so that going back, reloading and sharing a link work.
export const MESSAGES = '/mensajes'
export const channelPath = (id: string) => '/c/' + id
export const channelIn = (path: string) => /^\/c\/([\w-]+)$/.exec(path)?.[1]
