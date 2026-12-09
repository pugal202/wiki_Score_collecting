
const SYNC_QUEUE_KEY = 'scoremanager_sync_queue'

export const STORAGE_KEYS = {
  participants: 'participants',
  teams: 'teams',
  rounds: 'rounds',
  marks: 'marks',
}

// Read data safely from localStorage
export function readLocalData(key) {
  try {
    const data = localStorage.getItem(key)
    return data ? JSON.parse(data) : []
  } catch (error) {
    console.error(`Error reading ${key}:`, error)
    return []
  }
}

// Save data locally
export function saveLocalData(key, data) {
  try {
    localStorage.setItem(key, JSON.stringify(data))
    return true
  } catch (error) {
    console.error(`Error saving ${key}:`, error)
    throw error
  }
}

// Add an operation to the sync queue
export function addToSyncQueue(operation) {
  if (
    !operation ||
    !['participants', 'teams', 'rounds', 'marks'].includes(operation.table) ||
    !['upsert', 'delete'].includes(operation.action) ||
    !operation.record?.id
  ) {
    throw new Error('Invalid sync operation.')
  }

  const queue = getSyncQueue()

  const queueItem = {
    ...operation,
    queueId: crypto.randomUUID(),
    queuedAt: new Date().toISOString(),
  }

  queue.push(queueItem)

  saveLocalData(SYNC_QUEUE_KEY, queue)

  // Notify components that pending operations changed
  notifySyncQueueChanged()

  return queueItem
}

// Get pending operations
export function getSyncQueue() {
  const queue = readLocalData(SYNC_QUEUE_KEY)

  return Array.isArray(queue) ? queue : []
}

// Remove only successfully synced operations
export function removeFromSyncQueue(queueIds) {
  if (!Array.isArray(queueIds) || queueIds.length === 0) {
    return
  }

  const queue = getSyncQueue()
  const successfulIds = new Set(queueIds)

  const remaining = queue.filter(
    (item) => !successfulIds.has(item.queueId)
  )

  saveLocalData(SYNC_QUEUE_KEY, remaining)

  // Notify components after successful sync removal
  notifySyncQueueChanged()
}

// Get the number of pending operations
export function getPendingSyncCount() {
  return getSyncQueue().length
}

// Notify other components in this browser tab
export function notifyDataChanged(key) {
  if (typeof window === 'undefined') return

  window.dispatchEvent(
    new CustomEvent(`${key}Updated`)
  )
}

// Notify components when the sync queue changes
export function notifySyncQueueChanged() {
  if (typeof window === 'undefined') return

  window.dispatchEvent(
    new Event('syncQueueUpdated')
  )
}
