
import { useEffect, useState } from 'react'
import {
  Plus,
  Pencil,
  Trash2,
  X,
  Trophy,
  CheckCircle,
  Circle,
  Clock,
} from 'lucide-react'
import { addToSyncQueue, notifyDataChanged } from './storage'

const getRounds = () => {
  try {
    const saved = JSON.parse(localStorage.getItem('rounds')) || []

    return saved.map((round) => ({
      ...round,
      type: round.type || 'Individual',
      status: round.status || 'Not Started',
    }))
  } catch {
    return []
  }
}

// Add or update a round in the sync queue
function queueRoundUpsert(round) {
  const now = new Date().toISOString()

  addToSyncQueue({
    table: 'rounds',
    action: 'upsert',
    record: {
      id: round.id,
      name: round.name,
      description: round.description || '',
      max_marks: round.maxMarks,
      type: round.type || 'Individual',
      status: round.status || 'Not Started',
      created_at: round.createdAt || now,
      updated_at: round.updatedAt || now,
      deleted_at: null,
    },
  })
}

function Rounds() {
  const [rounds, setRounds] = useState(getRounds)
  const [showModal, setShowModal] = useState(false)
  const [editingRound, setEditingRound] = useState(null)

  const [formData, setFormData] = useState({
    name: '',
    description: '',
    maxMarks: '',
    type: 'Individual',
  })

  useEffect(() => {
    localStorage.setItem('rounds', JSON.stringify(rounds))
    notifyDataChanged('rounds')
  }, [rounds])

  const completedCount = rounds.filter(
    (round) => round.status === 'Completed'
  ).length

  const inProgressCount = rounds.filter(
    (round) => round.status === 'In Progress'
  ).length

  const notStartedCount = rounds.filter(
    (round) => round.status === 'Not Started'
  ).length

  const openAddModal = () => {
    setEditingRound(null)
    setFormData({
      name: '',
      description: '',
      maxMarks: '',
      type: 'Individual',
    })
    setShowModal(true)
  }

  const openEditModal = (round) => {
    setEditingRound(round)
    setFormData({
      name: round.name,
      description: round.description || '',
      maxMarks: round.maxMarks,
      type: round.type || 'Individual',
    })
    setShowModal(true)
  }

  const handleSubmit = (e) => {
    e.preventDefault()

    const name = formData.name.trim()
    const maxMarks = Number(formData.maxMarks)

    if (!name || !maxMarks || maxMarks <= 0) {
      alert('Please enter a valid round name and maximum marks.')
      return
    }

    const duplicate = rounds.some(
      (round) =>
        round.name.toLowerCase() === name.toLowerCase() &&
        round.id !== editingRound?.id
    )

    if (duplicate) {
      alert('A round with this name already exists.')
      return
    }

    const now = new Date().toISOString()

    if (editingRound) {
      const existingRound = rounds.find(
        (round) => round.id === editingRound.id
      )

      const updatedRound = {
        ...existingRound,
        name,
        description: formData.description.trim(),
        maxMarks,
        type: formData.type,
        createdAt: existingRound?.createdAt || now,
        updatedAt: now,
      }

      queueRoundUpsert(updatedRound)

      setRounds((prev) =>
        prev.map((round) =>
          round.id === editingRound.id ? updatedRound : round
        )
      )
    } else {
      const newRound = {
        id: crypto.randomUUID(),
        name,
        description: formData.description.trim(),
        maxMarks,
        type: formData.type,
        status: 'Not Started',
        createdAt: now,
        updatedAt: now,
      }

      queueRoundUpsert(newRound)

      setRounds((prev) => [...prev, newRound])
    }

    setShowModal(false)
  }

  const updateStatus = (id, status) => {
    const existingRound = rounds.find((round) => round.id === id)

    if (!existingRound) return

    const now = new Date().toISOString()

    const updatedRound = {
      ...existingRound,
      status,
      updatedAt: now,
    }

    queueRoundUpsert(updatedRound)

    setRounds((prev) =>
      prev.map((round) =>
        round.id === id ? updatedRound : round
      )
    )
  }

  const deleteRound = (id) => {
    if (window.confirm('Are you sure you want to delete this round?')) {
      const now = new Date().toISOString()

      addToSyncQueue({
        table: 'rounds',
        action: 'delete',
        record: {
          id,
          updated_at: now,
          deleted_at: now,
        },
      })

      setRounds((prev) => prev.filter((round) => round.id !== id))
    }
  }

  const getStatusStyle = (status) => {
    switch (status) {
      case 'Completed':
        return 'bg-green-100 text-green-700'
      case 'In Progress':
        return 'bg-blue-100 text-blue-700'
      default:
        return 'bg-gray-100 text-gray-600'
    }
  }

  const getStatusIcon = (status) => {
    switch (status) {
      case 'Completed':
        return <CheckCircle size={16} />
      case 'In Progress':
        return <Clock size={16} />
      default:
        return <Circle size={16} />
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Rounds</h1>
          <p className="mt-1 text-sm text-gray-500">
            Manage rounds, maximum marks and completion status.
          </p>
        </div>

        <button
          onClick={openAddModal}
          className="flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-white hover:bg-indigo-700"
        >
          <Plus size={18} />
          Add Round
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border bg-white p-5">
          <p className="text-sm text-gray-500">Total Rounds</p>
          <h2 className="mt-2 text-2xl font-bold">{rounds.length}</h2>
        </div>

        <div className="rounded-xl border bg-white p-5">
          <p className="text-sm text-gray-500">Not Started</p>
          <h2 className="mt-2 text-2xl font-bold text-gray-600">
            {notStartedCount}
          </h2>
        </div>

        <div className="rounded-xl border bg-white p-5">
          <p className="text-sm text-gray-500">In Progress</p>
          <h2 className="mt-2 text-2xl font-bold text-blue-600">
            {inProgressCount}
          </h2>
        </div>

        <div className="rounded-xl border bg-white p-5">
          <p className="text-sm text-gray-500">Completed</p>
          <h2 className="mt-2 text-2xl font-bold text-green-600">
            {completedCount}
          </h2>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border bg-white">
        <div className="border-b p-5">
          <h2 className="font-semibold text-gray-800">All Rounds</h2>
        </div>

        {rounds.length === 0 ? (
          <div className="p-10 text-center">
            <Trophy className="mx-auto mb-3 text-gray-400" size={40} />
            <h3 className="font-semibold text-gray-700">
              No rounds added yet
            </h3>
            <p className="mt-1 text-sm text-gray-500">
              Add your first round to get started.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left">
              <thead className="bg-gray-50 text-sm text-gray-500">
                <tr>
                  <th className="px-5 py-4">Round</th>
                  <th className="px-5 py-4">Type</th>
                  <th className="px-5 py-4">Description</th>
                  <th className="px-5 py-4">Max Marks</th>
                  <th className="px-5 py-4">Status</th>
                  <th className="px-5 py-4">Actions</th>
                </tr>
              </thead>

              <tbody className="divide-y">
                {rounds.map((round, index) => {
                  const status = round.status || 'Not Started'

                  return (
                    <tr key={round.id}>
                      <td className="px-5 py-4 font-medium text-gray-800">
                        Round {index + 1}: {round.name}
                      </td>

                      <td className="px-5 py-4">
                        <span className="rounded-full bg-indigo-50 px-3 py-1.5 text-xs font-medium text-indigo-700">
                          {round.type || 'Individual'}
                        </span>
                      </td>

                      <td className="px-5 py-4 text-sm text-gray-500">
                        {round.description || '—'}
                      </td>

                      <td className="px-5 py-4 font-medium">
                        {round.maxMarks}
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium ${getStatusStyle(status)}`}
                        >
                          {getStatusIcon(status)}
                          {status}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex flex-wrap items-center gap-2">
                          {status !== 'Completed' && (
                            <button
                              onClick={() =>
                                updateStatus(
                                  round.id,
                                  status === 'Not Started'
                                    ? 'In Progress'
                                    : 'Completed'
                                )
                              }
                              className={`rounded-lg px-3 py-2 text-xs font-medium text-white ${
                                status === 'Not Started'
                                  ? 'bg-blue-600 hover:bg-blue-700'
                                  : 'bg-green-600 hover:bg-green-700'
                              }`}
                            >
                              {status === 'Not Started'
                                ? 'Start Round'
                                : 'Mark as Completed'}
                            </button>
                          )}

                          {status === 'Completed' && (
                            <button
                              onClick={() =>
                                updateStatus(round.id, 'In Progress')
                              }
                              className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-medium text-blue-700 hover:bg-blue-100"
                            >
                              Reopen
                            </button>
                          )}

                          <button
                            onClick={() => openEditModal(round)}
                            className="rounded-lg p-2 text-blue-600 hover:bg-blue-50"
                            title="Edit round"
                          >
                            <Pencil size={17} />
                          </button>

                          <button
                            onClick={() => deleteRound(round.id)}
                            className="rounded-lg p-2 text-red-600 hover:bg-red-50"
                            title="Delete round"
                          >
                            <Trash2 size={17} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-xl font-bold text-gray-800">
                {editingRound ? 'Edit Round' : 'Add New Round'}
              </h2>

              <button
                onClick={() => setShowModal(false)}
                className="text-gray-500 hover:text-gray-800"
              >
                <X size={22} />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  Round Name
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  placeholder="Enter round name"
                  className="w-full rounded-lg border px-3 py-2.5 outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  Round Type
                </label>
                <select
                  value={formData.type}
                  onChange={(e) =>
                    setFormData({ ...formData, type: e.target.value })
                  }
                  className="w-full rounded-lg border px-3 py-2.5 outline-none focus:border-indigo-500"
                >
                  <option value="Individual">Individual Round</option>
                  <option value="Team">Team Round</option>
                </select>
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  Description
                </label>
                <textarea
                  value={formData.description}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      description: e.target.value,
                    })
                  }
                  placeholder="Enter round description"
                  rows="3"
                  className="w-full rounded-lg border px-3 py-2.5 outline-none focus:border-indigo-500"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-gray-700">
                  Maximum Marks
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  value={formData.maxMarks}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      maxMarks: e.target.value,
                    })
                  }
                  placeholder="Example: 20"
                  className="w-full rounded-lg border px-3 py-2.5 outline-none focus:border-indigo-500"
                />
              </div>

              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-lg border px-4 py-2 text-gray-600 hover:bg-gray-50"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="rounded-lg bg-indigo-600 px-5 py-2 text-white hover:bg-indigo-700"
                >
                  {editingRound ? 'Save Changes' : 'Add Round'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default Rounds
