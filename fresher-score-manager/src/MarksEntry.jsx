
import { useEffect, useMemo, useState } from 'react'
import {
  Save,
  Search,
  ClipboardList,
  CheckCircle,
  Users,
  Trophy,
  RefreshCw,
} from 'lucide-react'
import { addToSyncQueue } from './storage'

const readStorage = (key) => {
  try {
    const data = JSON.parse(localStorage.getItem(key))
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}

// Add a mark operation to the local sync queue
function queueMarkUpsert(mark) {
  addToSyncQueue({
    table: 'marks',
    action: 'upsert',
    record: {
      id: mark.id,
      round_id: mark.roundId,
      round_name: mark.roundName,
      entity_id: mark.entityId,
      entity_name: mark.entityName,
      entity_type: mark.entityType,
      marks: mark.marks,
      max_marks: mark.maxMarks,
      updated_at: mark.updatedAt || new Date().toISOString(),
      deleted_at: null,
    },
  })
}

function MarksEntry() {
  const [rounds, setRounds] = useState(() => readStorage('rounds'))
  const [participants, setParticipants] = useState(() =>
    readStorage('participants')
  )
  const [teams, setTeams] = useState(() => readStorage('teams'))
  const [savedMarks, setSavedMarks] = useState(() =>
    readStorage('marks')
  )

  const [selectedRoundId, setSelectedRoundId] = useState('')
  const [search, setSearch] = useState('')
  const [marksInput, setMarksInput] = useState({})
  const [message, setMessage] = useState('')

  // Reload all data from localStorage
  const refreshData = () => {
    setRounds(readStorage('rounds'))
    setParticipants(readStorage('participants'))
    setTeams(readStorage('teams'))
    setSavedMarks(readStorage('marks'))
  }

  // Refresh whenever Marks Entry opens and when stored data changes
  useEffect(() => {
    refreshData()

    const handleStorageChange = () => refreshData()

    window.addEventListener('storage', handleStorageChange)
    window.addEventListener('focus', handleStorageChange)
    window.addEventListener('roundsUpdated', handleStorageChange)
    window.addEventListener('participantsUpdated', handleStorageChange)
    window.addEventListener('teamsUpdated', handleStorageChange)
    window.addEventListener('marksUpdated', handleStorageChange)

    return () => {
      window.removeEventListener('storage', handleStorageChange)
      window.removeEventListener('focus', handleStorageChange)
      window.removeEventListener('roundsUpdated', handleStorageChange)
      window.removeEventListener('participantsUpdated', handleStorageChange)
      window.removeEventListener('teamsUpdated', handleStorageChange)
      window.removeEventListener('marksUpdated', handleStorageChange)
    }
  }, [])

  const selectedRound = rounds.find(
    (round) => String(round.id) === String(selectedRoundId)
  )

  const entities = useMemo(() => {
    if (!selectedRound) return []

    if (selectedRound.type === 'Team') {
      return teams.map((team) => ({
        id: team.id,
        name: team.name,
        details: `${(team.participantIds || []).length} members`,
        type: 'Team',
      }))
    }

    return participants.map((participant) => ({
      id: participant.id,
      name: participant.name,
      details: [
        participant.registerNumber || participant.collegeId,
        participant.section,
      ]
        .filter(Boolean)
        .join(' • '),
      type: 'Individual',
    }))
  }, [selectedRound, teams, participants])

  // Load previously saved marks when the selected round changes
  useEffect(() => {
    if (!selectedRound) {
      setMarksInput({})
      return
    }

    const initialMarks = {}

    entities.forEach((entity) => {
      const existing = savedMarks.find(
        (item) =>
          String(item.roundId) === String(selectedRound.id) &&
          String(item.entityId) === String(entity.id)
      )

      initialMarks[entity.id] =
        existing?.marks !== undefined ? String(existing.marks) : ''
    })

    setMarksInput(initialMarks)
    setMessage('')
  }, [selectedRoundId, rounds, entities, savedMarks])

  const filteredEntities = entities.filter((entity) => {
    const query = search.toLowerCase()

    return (
      entity.name.toLowerCase().includes(query) ||
      entity.details.toLowerCase().includes(query)
    )
  })

  const handleMarkChange = (entityId, value) => {
    if (value !== '' && !/^\d*\.?\d*$/.test(value)) return

    setMarksInput((prev) => ({
      ...prev,
      [entityId]: value,
    }))

    setMessage('')
  }

  const handleSaveAll = () => {
    if (!selectedRound) {
      setMessage('Please select a round.')
      return
    }

    if (entities.length === 0) {
      setMessage('No participants or teams found for this round.')
      return
    }

    const invalidEntity = entities.find((entity) => {
      const value = marksInput[entity.id]

      return (
        value === '' ||
        value === undefined ||
        !Number.isFinite(Number(value)) ||
        Number(value) < 0 ||
        Number(value) > Number(selectedRound.maxMarks)
      )
    })

    if (invalidEntity) {
      setMessage(
        `Enter valid marks for ${invalidEntity.name}. Marks must be between 0 and ${selectedRound.maxMarks}.`
      )
      return
    }

    const updatedRecords = [...savedMarks]
    const now = new Date().toISOString()
    const recordsToQueue = []

    entities.forEach((entity) => {
      const markValue = Number(marksInput[entity.id])

      const existingIndex = updatedRecords.findIndex(
        (item) =>
          String(item.roundId) === String(selectedRound.id) &&
          String(item.entityId) === String(entity.id)
      )

      const existingRecord =
        existingIndex >= 0 ? updatedRecords[existingIndex] : null

      const record = {
        id: existingRecord?.id || crypto.randomUUID(),
        roundId: selectedRound.id,
        roundName: selectedRound.name,
        entityId: entity.id,
        entityName: entity.name,
        entityType: entity.type,
        marks: markValue,
        maxMarks: Number(selectedRound.maxMarks),
        updatedAt: now,
      }

      if (existingIndex >= 0) {
        updatedRecords[existingIndex] = record
      } else {
        updatedRecords.push(record)
      }

      recordsToQueue.push(record)
    })

    // Save locally first, so marks remain available offline
    localStorage.setItem('marks', JSON.stringify(updatedRecords))

    // Add every saved mark to the sync queue
    recordsToQueue.forEach(queueMarkUpsert)

    setSavedMarks(updatedRecords)

    // Notify other components in this browser tab
    window.dispatchEvent(new Event('marksUpdated'))

    setMessage('All marks saved successfully!')
  }

  const enteredCount = entities.filter((entity) =>
    savedMarks.some(
      (item) =>
        String(item.roundId) === String(selectedRoundId) &&
        String(item.entityId) === String(entity.id)
    )
  ).length

  const totalMarks = entities.reduce((total, entity) => {
    const value = marksInput[entity.id]

    return (
      total +
      (value !== '' && value !== undefined ? Number(value) || 0 : 0)
    )
  }, 0)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">
            Marks Entry
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Enter and manage marks for individual and team rounds.
          </p>
        </div>

        <button
          onClick={refreshData}
          className="flex items-center gap-2 rounded-lg border bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          <RefreshCw size={17} />
          Refresh Data
        </button>
      </div>

      <div className="rounded-xl border bg-white p-5">
        <label className="mb-2 block text-sm font-medium text-gray-700">
          Select Round
        </label>

        <select
          value={selectedRoundId}
          onChange={(e) => {
            setSelectedRoundId(e.target.value)
            setSearch('')
            setMessage('')
          }}
          className="w-full rounded-lg border px-3 py-3 outline-none focus:border-indigo-500"
        >
          <option value="">Choose a round</option>

          {rounds.map((round) => (
            <option key={round.id} value={round.id}>
              {round.name} ({round.type || 'Individual'} • Max {round.maxMarks} marks)
            </option>
          ))}
        </select>

        {rounds.length === 0 && (
          <p className="mt-3 text-sm text-red-600">
            No rounds found. Please create a round in the Rounds page and refresh.
          </p>
        )}

        {selectedRound && (
          <div className="mt-4 flex flex-wrap gap-3">
            <span className="rounded-lg bg-indigo-50 px-3 py-2 text-sm text-indigo-700">
              {selectedRound.type || 'Individual'} Round
            </span>

            <span className="rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-700">
              Maximum: {selectedRound.maxMarks} marks
            </span>

            <span className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">
              {enteredCount} / {entities.length} saved
            </span>
          </div>
        )}
      </div>

      {!selectedRound ? (
        <div className="rounded-xl border bg-white p-12 text-center">
          <ClipboardList
            size={42}
            className="mx-auto mb-3 text-gray-400"
          />
          <h3 className="font-semibold text-gray-700">
            Select a round to enter marks
          </h3>
          <p className="mt-1 text-sm text-gray-500">
            Participants or teams will appear here.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border bg-white p-5">
              <div className="flex items-center gap-2 text-sm text-gray-500">
                <Users size={18} />
                Total {selectedRound.type === 'Team' ? 'Teams' : 'Participants'}
              </div>
              <h2 className="mt-2 text-2xl font-bold">
                {entities.length}
              </h2>
            </div>

            <div className="rounded-xl border bg-white p-5">
              <div className="flex items-center gap-2 text-sm text-gray-500">
                <CheckCircle size={18} />
                Marks Saved
              </div>
              <h2 className="mt-2 text-2xl font-bold text-green-600">
                {enteredCount}
              </h2>
            </div>

            <div className="rounded-xl border bg-white p-5">
              <div className="flex items-center gap-2 text-sm text-gray-500">
                <Trophy size={18} />
                Current Total
              </div>
              <h2 className="mt-2 text-2xl font-bold text-indigo-600">
                {totalMarks}
              </h2>
            </div>
          </div>

          <div className="overflow-hidden rounded-xl border bg-white">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b p-5">
              <div>
                <h2 className="font-semibold text-gray-800">
                  {selectedRound.type === 'Team'
                    ? 'Team Marks'
                    : 'Participant Marks'}
                </h2>
                <p className="mt-1 text-sm text-gray-500">
                  Enter marks out of {selectedRound.maxMarks}.
                </p>
              </div>

              <div className="relative w-full sm:w-64">
                <Search
                  size={18}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search..."
                  className="w-full rounded-lg border py-2 pl-10 pr-3 outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {entities.length === 0 ? (
              <div className="p-10 text-center text-sm text-gray-500">
                No {selectedRound.type === 'Team' ? 'teams' : 'participants'} found.
                Add them first in the respective page.
              </div>
            ) : filteredEntities.length === 0 ? (
              <div className="p-8 text-center text-sm text-gray-500">
                No matching records found.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[650px] text-left">
                  <thead className="bg-gray-50 text-sm text-gray-500">
                    <tr>
                      <th className="px-5 py-4">S.No</th>
                      <th className="px-5 py-4">
                        {selectedRound.type === 'Team'
                          ? 'Team Name'
                          : 'Participant Name'}
                      </th>
                      <th className="px-5 py-4">Details</th>
                      <th className="px-5 py-4">Marks</th>
                      <th className="px-5 py-4">Maximum</th>
                      <th className="px-5 py-4">Status</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y">
                    {filteredEntities.map((entity, index) => {
                      const value = marksInput[entity.id] ?? ''

                      const isSaved = savedMarks.some(
                        (item) =>
                          String(item.roundId) === String(selectedRound.id) &&
                          String(item.entityId) === String(entity.id)
                      )

                      return (
                        <tr key={entity.id}>
                          <td className="px-5 py-4 text-gray-500">
                            {index + 1}
                          </td>

                          <td className="px-5 py-4 font-medium text-gray-800">
                            {entity.name}
                          </td>

                          <td className="px-5 py-4 text-sm text-gray-500">
                            {entity.details || '—'}
                          </td>

                          <td className="px-5 py-4">
                            <input
                              type="number"
                              min="0"
                              max={selectedRound.maxMarks}
                              step="any"
                              value={value}
                              onChange={(e) =>
                                handleMarkChange(entity.id, e.target.value)
                              }
                              placeholder="Enter marks"
                              className="w-28 rounded-lg border px-3 py-2 outline-none focus:border-indigo-500"
                            />
                          </td>

                          <td className="px-5 py-4 text-gray-500">
                            {selectedRound.maxMarks}
                          </td>

                          <td className="px-5 py-4">
                            {isSaved ? (
                              <span className="inline-flex items-center gap-1 text-xs font-medium text-green-600">
                                <CheckCircle size={15} />
                                Saved
                              </span>
                            ) : (
                              <span className="text-xs text-gray-400">
                                Not saved
                              </span>
                            )}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t p-5">
              <p className="text-sm text-gray-500">
                {filteredEntities.length} records displayed
              </p>

              <button
                onClick={handleSaveAll}
                disabled={entities.length === 0}
                className="flex items-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 font-medium text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Save size={18} />
                Save All Marks
              </button>
            </div>
          </div>

          {message && (
            <div
              className={`rounded-lg p-3 text-sm ${
                message.includes('successfully')
                  ? 'bg-green-50 text-green-700'
                  : 'bg-red-50 text-red-700'
              }`}
            >
              {message}
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default MarksEntry
