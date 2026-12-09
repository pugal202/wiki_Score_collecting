
import { useEffect, useState } from 'react'
import { Wifi, WifiOff } from 'lucide-react'
import { isOnline, subscribeToNetworkStatus } from './sync'

function SyncStatus() {
  const [online, setOnline] = useState(isOnline())

  useEffect(() => {
    const unsubscribe = subscribeToNetworkStatus(setOnline)

    return unsubscribe
  }, [])

  return (
    <div
      className={`flex items-center gap-2 rounded-full px-3 py-2 text-sm font-medium ${
        online
          ? 'bg-green-100 text-green-700'
          : 'bg-red-100 text-red-700'
      }`}
    >
      {online ? <Wifi size={16} /> : <WifiOff size={16} />}

      {online ? 'Online' : 'Offline'}
    </div>
  )
}

export default SyncStatus
