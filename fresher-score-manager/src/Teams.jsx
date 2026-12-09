
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  X,
  Users,
  Upload,
  UserPlus,
  FileSpreadsheet,
  CheckCircle,
} from 'lucide-react'
import * as XLSX from 'xlsx'
import mammoth from 'mammoth/mammoth.browser'
import * as pdfjsLib from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

import {
  addToSyncQueue,
  notifyDataChanged,
} from './storage'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker

// --------------------------------------------------
// IMPORT HELPERS
// --------------------------------------------------

const normalizeHeader = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

const cleanRows = (rows) =>
  rows
    .map((row) =>
      Array.isArray(row)
        ? row.map((cell) => String(cell ?? '').trim())
        : []
    )
    .filter((row) => row.some((cell) => cell !== ''))

const splitRegisterNumbers = (value) =>
  String(value || '')
    .split(/[,;\n\r]+/)
    .map((item) => item.trim())
    .filter(Boolean)

// Read Excel and CSV files
const readExcelFile = async (file) => {
  const buffer = await file.arrayBuffer()
  const workbook = XLSX.read(buffer, { type: 'array' })

  if (!workbook.SheetNames.length) {
    throw new Error('No worksheet found.')
  }

  const sheet = workbook.Sheets[workbook.SheetNames[0]]

  const rows = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    defval: '',
    raw: false,
  })

  return cleanRows(rows)
}

// Read Word documents
const readWordFile = async (file) => {
  const buffer = await file.arrayBuffer()

  const result = await mammoth.convertToHtml({
    arrayBuffer: buffer,
  })

  const document = new DOMParser().parseFromString(
    result.value,
    'text/html'
  )

  const tables = [...document.querySelectorAll('table')]

  if (tables.length) {
    const allRows = []

    tables.forEach((table) => {
      const rows = [...table.querySelectorAll('tr')].map((tr) =>
        [...tr.querySelectorAll('th, td')].map((cell) =>
          cell.textContent.trim()
        )
      )

      allRows.push(...rows)
    })

    return cleanRows(allRows)
  }

  // Fallback for simple text-based Word documents
  const raw = await mammoth.extractRawText({
    arrayBuffer: buffer,
  })

  const lines = raw.value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  const rows = lines.map((line) => {
    if (line.includes('|')) return line.split('|')
    if (line.includes('\t')) return line.split('\t')
    if (line.includes(';')) return line.split(';')
    return [line]
  })

  return cleanRows(rows)
}

// Read text-based PDF files
const readPdfFile = async (file) => {
  const buffer = await file.arrayBuffer()

  const pdf = await pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
  }).promise

  const allRows = []

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
    const page = await pdf.getPage(pageNumber)
    const content = await page.getTextContent()

    const items = content.items
      .filter((item) => item.str?.trim())
      .map((item) => ({
        text: item.str.trim(),
        x: item.transform[4],
        y: item.transform[5],
      }))

    const groupedRows = []

    items
      .sort((a, b) => b.y - a.y || a.x - b.x)
      .forEach((item) => {
        let row = groupedRows.find(
          (existing) => Math.abs(existing.y - item.y) < 4
        )

        if (!row) {
          row = { y: item.y, items: [] }
          groupedRows.push(row)
        }

        row.items.push(item)
      })

    groupedRows
      .sort((a, b) => b.y - a.y)
      .forEach((row) => {
        const cells = row.items
          .sort((a, b) => a.x - b.x)
          .map((item) => item.text)

        allRows.push(cells)
      })
  }

  return cleanRows(allRows)
}

// --------------------------------------------------
// FLEXIBLE COLUMN RECOGNITION
// --------------------------------------------------

const TEAM_HEADERS = [
  'teamname',
  'team',
  'groupname',
  'group',
  'teamtitle',
  'group title',
  'nameofteam',
  'nameofgroup',
]

const MEMBER_HEADERS = [
  'registernumbers',
  'registernumber',
  'registerno',
  'registrationnumber',
  'registrationno',
  'regno',
  'regnum',
  'usn',
  'rollnumber',
  'rollno',
  'studentid',
  'participantid',
  'memberid',
  'participants',
  'participant',
  'members',
  'member',
  'students',
  'student',
  'candidates',
  'candidate',
]

const isTeamHeader = (header) => {
  const value = normalizeHeader(header)

  return TEAM_HEADERS.some((alias) => {
    const normalizedAlias = normalizeHeader(alias)
    return value === normalizedAlias || value.includes(normalizedAlias)
  })
}

const isMemberHeader = (header) => {
  const value = normalizeHeader(header)

  return MEMBER_HEADERS.some((alias) => {
    const normalizedAlias = normalizeHeader(alias)
    return value === normalizedAlias || value.includes(normalizedAlias)
  })
}

// Find a header row even when it is not the first row
const findHeaderInformation = (rows) => {
  for (let rowIndex = 0; rowIndex < Math.min(rows.length, 30); rowIndex++) {
    const row = rows[rowIndex]

    const teamIndex = row.findIndex(isTeamHeader)

    const memberIndexes = row
      .map((cell, index) => (isMemberHeader(cell) ? index : -1))
      .filter((index) => index !== -1)

    if (teamIndex !== -1 && memberIndexes.length > 0) {
      return {
        headerRowIndex: rowIndex,
        teamIndex,
        memberIndexes,
      }
    }
  }

  return null
}

// Convert imported rows into team records
const convertRowsToTeams = (rows, participants) => {
  const data = cleanRows(rows)

  if (!data.length) return []

  const headerInfo = findHeaderInformation(data)

  if (headerInfo) {
    const { headerRowIndex, teamIndex, memberIndexes } = headerInfo

    return data
      .slice(headerRowIndex + 1)
      .map((row) => {
        const name = String(row[teamIndex] || '').trim()

        const registerNumbers = [
          ...new Set(
            memberIndexes.flatMap((index) =>
              splitRegisterNumbers(row[index])
            )
          ),
        ]

        return {
          name,
          registerNumbers,
        }
      })
      .filter((row) => row.name && row.registerNumbers.length > 0)
  }

  // Fallback for files without recognizable headings:
  // match register numbers against participants already in the app.
  const knownRegisters = new Set(
    participants
      .map((participant) =>
        String(
          participant.registerNumber || participant.collegeId || ''
        )
          .trim()
          .toLowerCase()
      )
      .filter(Boolean)
  )

  const parsedRows = []

  data.forEach((row) => {
    const cells = row.map((cell) => String(cell || '').trim())
    const possibleTeamName = cells.find((cell) => cell.length > 0)

    if (!possibleTeamName) return

    const registerNumbers = []

    cells.slice(1).forEach((cell) => {
      splitRegisterNumbers(cell).forEach((number) => {
        if (knownRegisters.has(number.toLowerCase())) {
          registerNumbers.push(number)
        }
      })
    })

    if (registerNumbers.length) {
      parsedRows.push({
        name: possibleTeamName,
        registerNumbers: [...new Set(registerNumbers)],
      })
    }
  })

  return parsedRows
}

// --------------------------------------------------
// TEAM SYNC HELPER
// --------------------------------------------------

function queueTeamUpsert(team) {
  const now = new Date().toISOString()

  addToSyncQueue({
    table: 'teams',
    action: 'upsert',
    record: {
      id: team.id,
      name: team.name,
      participant_ids: team.participantIds || [],
      created_at: team.createdAt || now,
      updated_at: team.updatedAt || now,
      deleted_at: null,
    },
  })
}

// --------------------------------------------------
// TEAMS COMPONENT
// --------------------------------------------------

function Teams() {
  const [participants] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('participants')) || []
    } catch {
      return []
    }
  })

  const [teams, setTeams] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('teams')) || []
    } catch {
      return []
    }
  })

  const [search, setSearch] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [teamName, setTeamName] = useState('')
  const [selectedParticipants, setSelectedParticipants] = useState([])
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [isReading, setIsReading] = useState(false)

  const [previewRows, setPreviewRows] = useState([])
  const [showPreview, setShowPreview] = useState(false)

  const fileInputRef = useRef(null)

  useEffect(() => {
    localStorage.setItem('teams', JSON.stringify(teams))
  }, [teams])

  const getRegisterNumber = (participant) =>
    String(
      participant.registerNumber || participant.collegeId || ''
    ).trim()

  const assignedIds = useMemo(
    () =>
      teams
        .filter((team) => team.id !== editingId)
        .flatMap((team) => team.participantIds || []),
    [teams, editingId]
  )

  const openAddForm = () => {
    setEditingId(null)
    setTeamName('')
    setSelectedParticipants([])
    setError('')
    setShowForm(true)
  }

  const openEditForm = (team) => {
    setEditingId(team.id)
    setTeamName(team.name)
    setSelectedParticipants(team.participantIds || [])
    setError('')
    setShowForm(true)
  }

  const toggleParticipant = (participantId) => {
    setSelectedParticipants((old) =>
      old.includes(participantId)
        ? old.filter((id) => id !== participantId)
        : [...old, participantId]
    )
  }

  // Save team and add operation to sync queue
  const saveTeam = (e) => {
    e.preventDefault()

    if (!teamName.trim()) {
      setError('Please enter a team name.')
      return
    }

    if (selectedParticipants.length === 0) {
      setError('Please select at least one participant.')
      return
    }

    const duplicateName = teams.some(
      (team) =>
        team.name.toLowerCase() === teamName.trim().toLowerCase() &&
        team.id !== editingId
    )

    if (duplicateName) {
      setError('A team with this name already exists.')
      return
    }

    const now = new Date().toISOString()

    if (editingId) {
      const existing = teams.find(
        (team) => team.id === editingId
      )

      const updatedTeam = {
        ...existing,
        name: teamName.trim(),
        participantIds: selectedParticipants,
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      }

      queueTeamUpsert(updatedTeam)

      setTeams((old) =>
        old.map((team) =>
          team.id === editingId ? updatedTeam : team
        )
      )
    } else {
      const newTeam = {
        id: crypto.randomUUID(),
        name: teamName.trim(),
        participantIds: selectedParticipants,
        createdAt: now,
        updatedAt: now,
      }

      queueTeamUpsert(newTeam)

      setTeams((old) => [
        ...old,
        newTeam,
      ])
    }

    setShowForm(false)
    setError('')
    setMessage('Team saved successfully.')
  }

  // Delete team and queue a soft-delete operation
  const deleteTeam = (id) => {
    if (window.confirm('Are you sure you want to delete this team?')) {
      const now = new Date().toISOString()

      addToSyncQueue({
        table: 'teams',
        action: 'delete',
        record: {
          id,
          updated_at: now,
          deleted_at: now,
        },
      })

      setTeams((old) =>
        old.filter((team) => team.id !== id)
      )

      setMessage('Team deleted successfully.')
    }
  }

  // ------------------------------------------------
  // IMPORT FILE
  // ------------------------------------------------

  const handleFileImport = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    setMessage('')
    setIsReading(true)

    try {
      const extension = file.name.split('.').pop().toLowerCase()
      let rows = []

      if (['xlsx', 'xls', 'csv'].includes(extension)) {
        rows = await readExcelFile(file)
      } else if (extension === 'docx') {
        rows = await readWordFile(file)
      } else if (extension === 'pdf') {
        rows = await readPdfFile(file)
      } else {
        throw new Error(
          'Unsupported file. Please upload Excel, CSV, PDF or Word (.docx).'
        )
      }

      if (!rows.length) {
        throw new Error(
          'No readable table data found in this document.'
        )
      }

      const parsedRows = convertRowsToTeams(rows, participants)

      if (!parsedRows.length) {
        throw new Error(
          'Could not identify team names and member register numbers. Please check the headings or file layout.'
        )
      }

      setPreviewRows(parsedRows)
      setShowPreview(true)
    } catch (error) {
      console.error('Team import error:', error)
      setMessage(
        error.message ||
          'Unable to read this file. Please check its format and try again.'
      )
    } finally {
      setIsReading(false)
      e.target.value = ''
    }
  }

  // ------------------------------------------------
  // CONFIRM IMPORT
  // ------------------------------------------------

  const confirmImport = () => {
    const participantMap = new Map(
      participants.map((participant) => [
        getRegisterNumber(participant).toLowerCase(),
        participant,
      ])
    )

    const existingNames = new Set(
      teams.map((team) => team.name.toLowerCase())
    )

    const alreadyAssigned = new Set(
      teams.flatMap((team) => team.participantIds || [])
    )

    const importedTeams = []
    let skipped = 0
    let invalidMembers = 0

    previewRows.forEach((row) => {
      const name = row.name.trim()
      const normalizedName = name.toLowerCase()

      if (
        existingNames.has(normalizedName) ||
        importedTeams.some(
          (team) => team.name.toLowerCase() === normalizedName
        )
      ) {
        skipped++
        return
      }

      const memberIds = []

      row.registerNumbers.forEach((number) => {
        const participant = participantMap.get(
          number.trim().toLowerCase()
        )

        if (!participant) {
          invalidMembers++
          return
        }

        if (
          alreadyAssigned.has(participant.id) ||
          memberIds.includes(participant.id)
        ) {
          invalidMembers++
          return
        }

        memberIds.push(participant.id)
      })

      if (!memberIds.length) {
        skipped++
        return
      }

      const now = new Date().toISOString()

      importedTeams.push({
        id: crypto.randomUUID(),
        name,
        participantIds: memberIds,
        createdAt: now,
        updatedAt: now,
      })

      memberIds.forEach((id) => alreadyAssigned.add(id))
    })

    if (importedTeams.length) {
      importedTeams.forEach(queueTeamUpsert)

      setTeams((old) => [
        ...old,
        ...importedTeams,
      ])
    }

    setMessage(
      `Imported ${importedTeams.length} team(s). Skipped ${skipped} row(s). ${invalidMembers} invalid or already assigned participant(s) skipped.`
    )

    setPreviewRows([])
    setShowPreview(false)
  }

  // ------------------------------------------------
  // FILTER AND SUMMARY
  // ------------------------------------------------

  const filteredTeams = teams.filter((team) => {
    const memberNames = (team.participantIds || [])
      .map((id) => participants.find((p) => p.id === id)?.name || '')
      .join(' ')

    return `${team.name} ${memberNames}`
      .toLowerCase()
      .includes(search.toLowerCase())
  })

  const availableParticipants = participants.filter(
    (participant) =>
      !assignedIds.includes(participant.id) ||
      selectedParticipants.includes(participant.id)
  )

  const totalAssigned = new Set(
    teams.flatMap((team) => team.participantIds || [])
  ).size

  // ------------------------------------------------
  // UI
  // ------------------------------------------------

  return (
    <div>
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Teams</h2>
          <p className="mt-1 text-sm text-slate-500">
            Create and manage teams for your event.
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv,.pdf,.docx"
            onChange={handleFileImport}
            className="hidden"
          />

          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isReading}
            className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
          >
            <Upload size={18} />
            {isReading ? 'Reading File...' : 'Import File'}
          </button>

          <button
            onClick={openAddForm}
            className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Plus size={18} />
            Add Team
          </button>
        </div>
      </div>

      {message && (
        <div className="mb-5 flex items-start justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-700">
          <p>{message}</p>
          <button onClick={() => setMessage('')}>
            <X size={17} />
          </button>
        </div>
      )}

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-4">
            <div className="rounded-lg bg-blue-100 p-3 text-blue-600">
              <Users size={25} />
            </div>
            <div>
              <p className="text-sm text-slate-500">Total Teams</p>
              <h3 className="text-2xl font-bold text-slate-900">
                {teams.length}
              </h3>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-4">
            <div className="rounded-lg bg-purple-100 p-3 text-purple-600">
              <UserPlus size={25} />
            </div>
            <div>
              <p className="text-sm text-slate-500">
                Participants in Teams
              </p>
              <h3 className="text-2xl font-bold text-slate-900">
                {totalAssigned}
              </h3>
            </div>
          </div>
        </div>
      </div>

      <div className="mb-5 rounded-xl border border-dashed border-blue-300 bg-blue-50 p-4">
        <div className="flex items-start gap-3">
          <FileSpreadsheet className="mt-1 text-blue-600" size={22} />

          <div>
            <p className="font-semibold text-slate-800">
              Import File Format
            </p>

            <p className="mt-1 text-sm text-slate-600">
              Upload Excel, CSV, PDF or Word (.docx) files. The importer
              looks for team/group headings and member, register number,
              USN, roll number or participant headings.
            </p>

            <p className="mt-2 text-xs text-slate-500">
              The header row can appear below a title or other introductory
              rows. Multiple register numbers can be separated by commas,
              semicolons or placed in separate member columns. Participants
              must already exist on the Participants page.
            </p>

            <p className="mt-1 text-xs text-slate-500">
              Scanned PDFs and older .doc files are not supported by this
              importer. PDF files need selectable text.
            </p>
          </div>
        </div>
      </div>

      <div className="mb-5 flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <Search size={19} className="text-slate-400" />

        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search teams or participants..."
          className="w-full text-sm outline-none"
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-4">Team Name</th>
                <th className="px-5 py-4">Team Members</th>
                <th className="px-5 py-4">Total Members</th>
                <th className="px-5 py-4 text-right">Actions</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {filteredTeams.map((team) => {
                const members = (team.participantIds || [])
                  .map((id) => participants.find((p) => p.id === id))
                  .filter(Boolean)

                return (
                  <tr key={team.id} className="hover:bg-slate-50">
                    <td className="px-5 py-4 font-semibold text-slate-800">
                      {team.name}
                    </td>

                    <td className="px-5 py-4">
                      <div className="space-y-2">
                        {members.map((member) => (
                          <div key={member.id}>
                            <p className="font-medium text-slate-700">
                              {member.name}
                            </p>
                            <p className="text-xs text-slate-400">
                              {getRegisterNumber(member)}
                            </p>
                          </div>
                        ))}

                        {members.length === 0 && (
                          <span className="text-slate-400">
                            No members assigned
                          </span>
                        )}
                      </div>
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {members.length}
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => openEditForm(team)}
                          title="Edit"
                          className="rounded-lg p-2 text-blue-600 hover:bg-blue-50"
                        >
                          <Pencil size={17} />
                        </button>

                        <button
                          onClick={() => deleteTeam(team.id)}
                          title="Delete"
                          className="rounded-lg p-2 text-red-500 hover:bg-red-50"
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}

              {filteredTeams.length === 0 && (
                <tr>
                  <td colSpan="4" className="px-5 py-16 text-center">
                    <Users className="mx-auto text-slate-300" size={35} />

                    <p className="mt-3 font-semibold text-slate-600">
                      {search ? 'No matching teams' : 'No teams created yet'}
                    </p>

                    <p className="mt-1 text-xs text-slate-400">
                      Add teams manually or import them using a file.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ADD / EDIT TEAM MODAL */}
      {showForm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-4">
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-6 flex items-center justify-between">
              <div>
                <h3 className="text-xl font-bold text-slate-900">
                  {editingId ? 'Edit Team' : 'Create Team'}
                </h3>

                <p className="mt-1 text-sm text-slate-500">
                  Enter the team details and select members.
                </p>
              </div>

              <button
                onClick={() => setShowForm(false)}
                className="rounded-lg p-2 hover:bg-slate-100"
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={saveTeam} className="space-y-5">
              <div>
                <label className="mb-2 block text-sm font-medium">
                  Team Name *
                </label>

                <input
                  value={teamName}
                  onChange={(e) => setTeamName(e.target.value)}
                  placeholder="Example: Team Alpha"
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <div className="mb-3 flex items-center justify-between">
                  <label className="text-sm font-medium">
                    Select Participants *
                  </label>

                  <span className="text-xs text-slate-500">
                    {selectedParticipants.length} selected
                  </span>
                </div>

                {availableParticipants.length === 0 ? (
                  <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">
                    No available participants. Add participants first or
                    remove them from another team.
                  </p>
                ) : (
                  <div className="max-h-64 space-y-2 overflow-y-auto rounded-lg border border-slate-200 p-3">
                    {availableParticipants.map((participant) => (
                      <label
                        key={participant.id}
                        className="flex cursor-pointer items-center gap-3 rounded-lg p-3 hover:bg-slate-50"
                      >
                        <input
                          type="checkbox"
                          checked={selectedParticipants.includes(
                            participant.id
                          )}
                          onChange={() =>
                            toggleParticipant(participant.id)
                          }
                          className="h-4 w-4 accent-blue-600"
                        />

                        <div>
                          <p className="text-sm font-medium text-slate-800">
                            {participant.name}
                          </p>

                          <p className="text-xs text-slate-500">
                            {getRegisterNumber(participant)} ·{' '}
                            {participant.section || 'No section'}
                          </p>
                        </div>
                      </label>
                    ))}
                  </div>
                )}
              </div>

              {error && (
                <p className="text-sm text-red-600">{error}</p>
              )}

              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowForm(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium"
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  {editingId ? 'Update Team' : 'Save Team'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* IMPORT PREVIEW MODAL */}
      {showPreview && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-4">
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-5 flex items-center justify-between">
              <div>
                <h3 className="text-xl font-bold text-slate-900">
                  Review Imported Teams
                </h3>

                <p className="mt-1 text-sm text-slate-500">
                  Check the team names and register numbers before importing.
                </p>
              </div>

              <button
                onClick={() => {
                  setShowPreview(false)
                  setPreviewRows([])
                }}
                className="rounded-lg p-2 hover:bg-slate-100"
              >
                <X size={20} />
              </button>
            </div>

            <div className="mb-4 rounded-lg bg-blue-50 p-3 text-sm text-blue-700">
              {previewRows.length} team record(s) found in your file.
            </div>

            <div className="max-h-80 overflow-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-4 py-3">Team Name</th>
                    <th className="px-4 py-3">Register Numbers</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {previewRows.map((row, index) => (
                    <tr key={index}>
                      <td className="px-4 py-3 font-medium text-slate-800">
                        {row.name}
                      </td>

                      <td className="px-4 py-3 text-slate-600">
                        {row.registerNumbers.join(', ')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-5 flex flex-wrap justify-end gap-3">
              <button
                onClick={() => {
                  setShowPreview(false)
                  setPreviewRows([])
                }}
                className="rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-medium"
              >
                Cancel
              </button>

              <button
                onClick={confirmImport}
                className="flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                <CheckCircle size={17} />
                Confirm Import
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default Teams
