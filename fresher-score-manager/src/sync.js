
import { supabase } from './supabase'

import {
  getSyncQueue,
  removeFromSyncQueue,
  notifySyncQueueChanged,
} from './storage'

// Prevent simultaneous sync operations
let syncInProgress = false

const ALLOWED_TABLES = [
  'participants',
  'teams',
  'rounds',
  'marks',
]

// --------------------------------------------------
// NETWORK STATUS
// --------------------------------------------------

export function isOnline() {
  return typeof navigator !== 'undefined' && navigator.onLine
}

export function subscribeToNetworkStatus(callback) {
  const handleOnline = () => callback(true)
  const handleOffline = () => callback(false)

  window.addEventListener('online', handleOnline)
  window.addEventListener('offline', handleOffline)

  return () => {
    window.removeEventListener('online', handleOnline)
    window.removeEventListener('offline', handleOffline)
  }
}

// --------------------------------------------------
// SYNC STATUS NOTIFICATION
// --------------------------------------------------

function notifySyncStatus(status, details = {}) {
  if (typeof window === 'undefined') return

  window.dispatchEvent(
    new CustomEvent('syncStatusChanged', {
      detail: { status, ...details },
    })
  )
}

// --------------------------------------------------
// PROCESS ONE QUEUED OPERATION
// --------------------------------------------------

async function processSyncOperation(operation) {
  const { table, action, record } = operation

  if (!ALLOWED_TABLES.includes(table)) {
    throw new Error(`Unsupported table: ${table}`)
  }

  if (!record?.id) {
    throw new Error('Operation is missing its record ID.')
  }

  if (action === 'upsert') {
    const { error } = await supabase
      .from(table)
      .upsert(record, { onConflict: 'id' })

    if (error) throw error

    return
  }

  if (action === 'delete') {
    const { error } = await supabase
      .from(table)
      .update({
        updated_at: record.updated_at,
        deleted_at: record.deleted_at,
      })
      .eq('id', record.id)

    if (error) throw error

    return
  }

  throw new Error(`Unsupported action: ${action}`)
}

// --------------------------------------------------
// UPLOAD PENDING OPERATIONS
// --------------------------------------------------

export async function syncPendingChanges() {
  if (syncInProgress) {
    return {
      success: false,
      message: 'A sync operation is already running.',
    }
  }

  if (!isOnline()) {
    return {
      success: false,
      message: 'No internet connection.',
    }
  }

  syncInProgress = true

  notifySyncStatus('syncing')

  let syncedCount = 0

  try {
    const queue = getSyncQueue()

    if (queue.length === 0) {
      notifySyncStatus('synced')

      return {
        success: true,
        synced: 0,
        message: 'Everything is already synced.',
      }
    }

    const successfulQueueIds = []

    // Process operations in their original order
    for (const operation of queue) {
      try {
        await processSyncOperation(operation)

        successfulQueueIds.push(operation.queueId)
        syncedCount++
      } catch (error) {
        console.error('Sync operation failed:', error)

        // Stop here to preserve the order of pending operations
        break
      }
    }

    // Remove only operations successfully uploaded
    removeFromSyncQueue(successfulQueueIds)

    const remainingCount = getSyncQueue().length

    if (remainingCount === 0) {
      notifySyncStatus('synced', {
        synced: syncedCount,
        pending: 0,
      })

      return {
        success: true,
        synced: syncedCount,
        pending: 0,
        message: 'All changes synced successfully.',
      }
    }

    notifySyncStatus('error', {
      synced: syncedCount,
      pending: remainingCount,
    })

    return {
      success: false,
      synced: syncedCount,
      pending: remainingCount,
      message: 'Some changes could not be synced. They remain saved locally.',
    }
  } catch (error) {
    console.error('Sync error:', error)

    notifySyncStatus('error', {
      synced: syncedCount,
    })

    return {
      success: false,
      synced: syncedCount,
      message: error.message || 'Unable to sync data.',
    }
  } finally {
    syncInProgress = false
  }
}
