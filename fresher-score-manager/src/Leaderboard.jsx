
import { useEffect, useMemo, useState } from 'react'
import {
  Trophy,
  Medal,
  Users,
  RefreshCw,
  Search,
} from 'lucide-react'

const readStorage = (key) => {
  try {
    const data = JSON.parse(localStorage.getItem(key))
    return Array.isArray(data) ? data : []
  } catch {
    return []
  }
}

function Leaderboard() {
  const [participants, setParticipants] = useState(() => readStorage('participants'))
  const [teams, setTeams] = useState(() => readStorage('teams'))
  const [rounds, setRounds] = useState(() => readStorage('rounds'))
  const [marks, setMarks] = useState(() => readStorage('marks'))
  const [activeTab, setActiveTab] = useState('Individual')
  const [search, setSearch] = useState('')

  const refreshData = () => {
    setParticipants(readStorage('participants'))
    setTeams(readStorage('teams'))
    setRounds(readStorage('rounds'))
    setMarks(readStorage('marks'))
  }

  useEffect(() => {
    refreshData()

    const refresh = () => refreshData()

    window.addEventListener('focus', refresh)
    window.addEventListener('storage', refresh)
    window.addEventListener('roundsUpdated', refresh)
    window.addEventListener('marksUpdated', refresh)

    return () => {
      window.removeEventListener('focus', refresh)
      window.removeEventListener('storage', refresh)
      window.removeEventListener('roundsUpdated', refresh)
      window.removeEventListener('marksUpdated', refresh)
    }
  }, [])

  const relevantRounds = rounds.filter(
    (round) => (round.type || 'Individual') === activeTab
  )

  const leaderboard = useMemo(() => {
    const entities =
      activeTab === 'Individual'
        ? participants.map((person) => ({
            id: person.id,
            name: person.name,
            details: person.registerNumber || person.collegeId || '—',
          }))
        : teams.map((team) => ({
            id: team.id,
            name: team.name,
            details: `${(team.participantIds || []).length} members`,
          }))

    const rows = entities.map((entity) => {
      const roundScores = {}

      relevantRounds.forEach((round) => {
        const record = marks.find(
          (item) =>
            String(item.roundId) === String(round.id) &&
            String(item.entityId) === String(entity.id)
        )

        roundScores[round.id] = record ? Number(record.marks) || 0 : 0
      })

      const total = Object.values(roundScores).reduce(
        (sum, score) => sum + score,
        0
      )

      const maximum = relevantRounds.reduce(
        (sum, round) => sum + (Number(round.maxMarks) || 0),
        0
      )

      return {
        ...entity,
        roundScores,
        total,
        maximum,
        percentage: maximum > 0 ? (total / maximum) * 100 : 0,
      }
    })

    rows.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name))

    let previousTotal = null
    let currentRank = 0

    return rows.map((row, index) => {
      if (previousTotal === null || row.total !== previousTotal) {
        currentRank = index + 1
      }

      previousTotal = row.total

      return {
        ...row,
        rank: currentRank,
      }
    })
  }, [activeTab, participants, teams, relevantRounds, marks])

  const filteredLeaderboard = leaderboard.filter((item) => {
    const query = search.toLowerCase()

    return (
      item.name.toLowerCase().includes(query) ||
      item.details.toLowerCase().includes(query)
    )
  })

  const topScore = leaderboard.length
    ? leaderboard[0].total
    : 0

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">
            Leaderboard
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Automatic rankings based on saved marks.
          </p>
        </div>

        <button
          onClick={refreshData}
          className="flex items-center gap-2 rounded-lg border bg-white px-4 py-2.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
        >
          <RefreshCw size={17} />
          Refresh
        </button>
      </div>

      <div className="flex gap-3">
        <button
          onClick={() => {
            setActiveTab('Individual')
            setSearch('')
          }}
          className={`rounded-lg px-5 py-3 font-medium ${
            activeTab === 'Individual'
              ? 'bg-indigo-600 text-white'
              : 'border bg-white text-gray-600'
          }`}
        >
          <Users size={17} className="mr-2 inline" />
          Individual
        </button>

        <button
          onClick={() => {
            setActiveTab('Team')
            setSearch('')
          }}
          className={`rounded-lg px-5 py-3 font-medium ${
            activeTab === 'Team'
              ? 'bg-indigo-600 text-white'
              : 'border bg-white text-gray-600'
          }`}
        >
          <Trophy size={17} className="mr-2 inline" />
          Teams
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border bg-white p-5">
          <p className="text-sm text-gray-500">
            Total {activeTab === 'Individual' ? 'Participants' : 'Teams'}
          </p>
          <h2 className="mt-2 text-2xl font-bold">
            {leaderboard.length}
          </h2>
        </div>

        <div className="rounded-xl border bg-white p-5">
          <p className="text-sm text-gray-500">Available Rounds</p>
          <h2 className="mt-2 text-2xl font-bold">
            {relevantRounds.length}
          </h2>
        </div>

        <div className="rounded-xl border bg-white p-5">
          <p className="text-sm text-gray-500">Highest Total</p>
          <h2 className="mt-2 text-2xl font-bold text-indigo-600">
            {topScore}
          </h2>
        </div>
      </div>

      {leaderboard.length > 0 && (
        <div className="rounded-xl border bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-semibold text-gray-800">
                {activeTab} Rankings
              </h2>
              <p className="mt-1 text-sm text-gray-500">
                Total score across {relevantRounds.length} {relevantRounds.length === 1 ? 'round' : 'rounds'}.
              </p>
            </div>

            <div className="relative w-full sm:w-64">
              <Search
                size={18}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"
              />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search..."
                className="w-full rounded-lg border py-2 pl-10 pr-3 outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="mt-5 overflow-x-auto">
            <table className="w-full min-w-[750px] text-left">
              <thead className="bg-gray-50 text-sm text-gray-500">
                <tr>
                  <th className="px-4 py-4">Rank</th>
                  <th className="px-4 py-4">
                    {activeTab === 'Individual' ? 'Participant' : 'Team'}
                  </th>
                  <th className="px-4 py-4">Details</th>

                  {relevantRounds.map((round) => (
                    <th key={round.id} className="px-4 py-4">
                      {round.name}
                      <span className="block text-xs font-normal">
                        Max: {round.maxMarks}
                      </span>
                    </th>
                  ))}

                  <th className="px-4 py-4">Total</th>
                  <th className="px-4 py-4">Percentage</th>
                </tr>
              </thead>

              <tbody className="divide-y">
                {filteredLeaderboard.map((item) => (
                  <tr key={item.id} className="hover:bg-gray-50">
                    <td className="px-4 py-4">
                      <span className="inline-flex items-center gap-2 font-semibold text-gray-800">
                        {item.rank === 1 ? (
                          <Medal size={20} className="text-yellow-500" />
                        ) : item.rank === 2 ? (
                          <Medal size={20} className="text-gray-400" />
                        ) : item.rank === 3 ? (
                          <Medal size={20} className="text-orange-500" />
                        ) : (
                          `#${item.rank}`
                        )}
                      </span>
                    </td>

                    <td className="px-4 py-4 font-medium text-gray-800">
                      {item.name}
                    </td>

                    <td className="px-4 py-4 text-sm text-gray-500">
                      {item.details}
                    </td>

                    {relevantRounds.map((round) => (
                      <td key={round.id} className="px-4 py-4 text-gray-700">
                        {item.roundScores[round.id]}
                      </td>
                    ))}

                    <td className="px-4 py-4 font-bold text-indigo-600">
                      {item.total} / {item.maximum}
                    </td>

                    <td className="px-4 py-4 text-sm font-medium text-gray-700">
                      {item.percentage.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {filteredLeaderboard.length === 0 && (
              <p className="p-8 text-center text-sm text-gray-500">
                No matching records found.
              </p>
            )}
          </div>
        </div>
      )}

      {leaderboard.length === 0 && (
        <div className="rounded-xl border bg-white p-12 text-center">
          <Trophy size={42} className="mx-auto mb-3 text-gray-400" />
          <h3 className="font-semibold text-gray-700">
            No {activeTab.toLowerCase()} records found
          </h3>
          <p className="mt-1 text-sm text-gray-500">
            Add {activeTab === 'Individual' ? 'participants' : 'teams'} first to see the leaderboard.
          </p>
        </div>
      )}

      {leaderboard.length > 0 && relevantRounds.length === 0 && (
        <p className="rounded-lg bg-yellow-50 p-3 text-sm text-yellow-700">
          No {activeTab.toLowerCase()} rounds have been created yet.
        </p>
      )}
    </div>
  )
}

export default Leaderboard
