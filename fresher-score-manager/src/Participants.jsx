
import { useEffect, useState } from 'react'
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  X,
  Users,
  FileSpreadsheet,
  Upload,
} from 'lucide-react'
import * as XLSX from 'xlsx'
import * as mammoth from 'mammoth/mammoth.browser'
import * as pdfjsLib from 'pdfjs-dist'
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

import { addToSyncQueue } from './storage'

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker

// Recognised participant name headings
const NAME_HEADERS = [
  'participantname',
  'name',
  'studentname',
  'fullname',
  'studentfullname',
  'candidatename',
  'nameofstudent',
  'nameofcandidate',
  'participant',
  'student',
]

// Recognised register number headings
const REGISTER_HEADERS = [
  'registernumber',
  'registerno',
  'registrationnumber',
  'registrationno',
  'regno',
  'regnum',
  'regid',
  'usn',
  'universityseatnumber',
  'rollnumber',
  'rollno',
  'rollnum',
  'studentid',
  'collegeid',
  'idnumber',
  'admissionnumber',
  'enrollmentnumber',
  'enrollmentno',
]

// Optional section headings
const SECTION_HEADERS = [
  'section',
  'classsection',
  'class',
  'departmentsection',
  'deptsection',
  'branchsection',
  'semester',
  'year',
]

const normalizeHeader = (value) =>
  String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')

const matchesHeader = (value, aliases) => {
  const heading = normalizeHeader(value)

  return aliases.some(
    (alias) =>
      heading === alias ||
      heading.includes(alias)
  )
}

// Add participant changes to the local sync queue
function queueParticipantUpsert(participant) {
  const now = new Date().toISOString()

  addToSyncQueue({
    table: 'participants',
    action: 'upsert',
    record: {
      id: participant.id,
      name: participant.name,
      register_number: participant.registerNumber,
      section: participant.section || '',
      created_at: participant.createdAt || now,
      updated_at: participant.updatedAt || now,
      deleted_at: null,
    },
  })
}

function Participants() {
  const [participants, setParticipants] = useState(() => {
    try {
      const saved = JSON.parse(
        localStorage.getItem('participants')
      ) || []

      return saved.map((p) => ({
        ...p,
        registerNumber: String(
          p.registerNumber || p.collegeId || ''
        ),
        section: p.section || '',
      }))
    } catch {
      return []
    }
  })

  const [search, setSearch] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)

  const [name, setName] = useState('')
  const [registerNumber, setRegisterNumber] = useState('')
  const [section, setSection] = useState('')
  const [error, setError] = useState('')
  const [importMessage, setImportMessage] = useState('')
  const [isImporting, setIsImporting] = useState(false)

  // Save participants locally
  useEffect(() => {
    localStorage.setItem(
      'participants',
      JSON.stringify(participants)
    )
  }, [participants])

  // Open add form
  const openAddForm = () => {
    setEditingId(null)
    setName('')
    setRegisterNumber('')
    setSection('')
    setError('')
    setShowForm(true)
  }

  // Open edit form
  const openEditForm = (participant) => {
    setEditingId(participant.id)
    setName(participant.name)
    setRegisterNumber(participant.registerNumber || '')
    setSection(participant.section || '')
    setError('')
    setShowForm(true)
  }

  // Save participant
  const saveParticipant = (e) => {
    e.preventDefault()

    if (!name.trim() || !registerNumber.trim()) {
      setError(
        'Please enter the participant name and register number.'
      )
      return
    }

    const duplicate = participants.some(
      (p) =>
        String(p.registerNumber || p.collegeId || '')
          .trim()
          .toLowerCase() === registerNumber.trim().toLowerCase() &&
        p.id !== editingId
    )

    if (duplicate) {
      setError('This register number already exists.')
      return
    }

    const now = new Date().toISOString()

    if (editingId) {
      const existing = participants.find(
        (p) => p.id === editingId
      )

      const updatedParticipant = {
        ...existing,
        name: name.trim(),
        registerNumber: registerNumber.trim(),
        section: section.trim(),
        createdAt: existing?.createdAt || now,
        updatedAt: now,
      }

      queueParticipantUpsert(updatedParticipant)

      setParticipants((old) =>
        old.map((p) =>
          p.id === editingId
            ? updatedParticipant
            : p
        )
      )
    } else {
      const newParticipant = {
        id: crypto.randomUUID(),
        name: name.trim(),
        registerNumber: registerNumber.trim(),
        section: section.trim(),
        createdAt: now,
        updatedAt: now,
      }

      queueParticipantUpsert(newParticipant)

      setParticipants((old) => [
        ...old,
        newParticipant,
      ])
    }

    setShowForm(false)
    setError('')
  }

  // Read Excel and CSV files
  const parseExcelFile = async (file) => {
    const data = await file.arrayBuffer()

    const workbook = XLSX.read(data, {
      type: 'array',
    })

    const firstSheet =
      workbook.Sheets[workbook.SheetNames[0]]

    if (!firstSheet) {
      throw new Error('No worksheet found in this file.')
    }

    return XLSX.utils.sheet_to_json(firstSheet, {
      header: 1,
      defval: '',
      raw: false,
    })
  }

  // Read Word DOCX files
  const parseWordFile = async (file) => {
    const arrayBuffer = await file.arrayBuffer()

    const result = await mammoth.convertToHtml({
      arrayBuffer,
    })

    const parser = new DOMParser()
    const doc = parser.parseFromString(
      result.value,
      'text/html'
    )

    const tables = [
      ...doc.querySelectorAll('table'),
    ]

    if (tables.length > 0) {
      return tables.flatMap((table) =>
        [...table.querySelectorAll('tr')].map((tr) =>
          [
            ...tr.querySelectorAll('th, td'),
          ].map((cell) => cell.textContent.trim())
        )
      )
    }

    const textResult = await mammoth.extractRawText({
      arrayBuffer,
    })

    return textResult.value
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) =>
        line.split(/\t|\||,/).map((cell) => cell.trim())
      )
  }

  // Read text-based PDF files
  const parsePdfFile = async (file) => {
    const data = new Uint8Array(
      await file.arrayBuffer()
    )

    const pdf = await pdfjsLib.getDocument({
      data,
    }).promise

    const rows = []

    for (
      let pageNumber = 1;
      pageNumber <= pdf.numPages;
      pageNumber++
    ) {
      const page = await pdf.getPage(pageNumber)
      const content = await page.getTextContent()

      const lines = new Map()

      content.items.forEach((item) => {
        if (!item.str?.trim()) return

        const x = item.transform[4]
        const y = Math.round(item.transform[5])

        if (!lines.has(y)) {
          lines.set(y, [])
        }

        lines.get(y).push({
          x,
          text: item.str.trim(),
        })
      })

      const sortedLines = [...lines.entries()].sort(
        (a, b) => b[0] - a[0]
      )

      sortedLines.forEach(([, items]) => {
        items.sort((a, b) => a.x - b.x)

        const cells = []
        let previousX = null

        items.forEach((item) => {
          if (
            previousX !== null &&
            item.x - previousX > 35
          ) {
            cells.push('')
          }

          cells.push(item.text)
          previousX = item.x
        })

        rows.push(cells)
      })
    }

    if (rows.length === 0) {
      throw new Error(
        'No selectable text found. This PDF may be scanned or image-based and needs OCR.'
      )
    }

    return rows
  }

  // Convert extracted rows into participant records
  const convertRowsToParticipants = (rows) => {
    const cleanRows = rows
      .map((row) =>
        Array.isArray(row)
          ? row.map((cell) => String(cell ?? '').trim())
          : []
      )
      .filter((row) => row.some(Boolean))

    if (cleanRows.length === 0) {
      throw new Error(
        'No participant records found in this file.'
      )
    }

    // Find a row containing recognised name and register headings
    const headerIndex = cleanRows.findIndex((row) => {
      const hasName = row.some((cell) =>
        matchesHeader(cell, NAME_HEADERS)
      )

      const hasRegister = row.some((cell) =>
        matchesHeader(cell, REGISTER_HEADERS)
      )

      return hasName && hasRegister
    })

    // Standard table with headings
    if (headerIndex !== -1) {
      const headers = cleanRows[headerIndex]

      const nameIndex = headers.findIndex((cell) =>
        matchesHeader(cell, NAME_HEADERS)
      )

      const registerIndex = headers.findIndex((cell) =>
        matchesHeader(cell, REGISTER_HEADERS)
      )

      const sectionIndex = headers.findIndex((cell) =>
        matchesHeader(cell, SECTION_HEADERS)
      )

      return cleanRows
        .slice(headerIndex + 1)
        .map((row) => ({
          name: row[nameIndex] || '',
          registerNumber: row[registerIndex] || '',
          section:
            sectionIndex !== -1
              ? row[sectionIndex] || ''
              : '',
        }))
    }

    // Fallback for files without recognised headings
    const imported = []

    cleanRows.forEach((row) => {
      const registerIndex = row.findIndex((cell) => {
        const value = cell.replace(/\s/g, '')

        return (
          value.length >= 5 &&
          /[A-Z]/i.test(value) &&
          /\d/.test(value) &&
          /^[A-Z0-9/-]+$/i.test(value)
        )
      })

      if (registerIndex === -1) return

      const registerNumber = row[registerIndex]

      const possibleNames = row.filter(
        (cell, index) =>
          index !== registerIndex &&
          cell &&
          !/^\d+$/.test(cell) &&
          !matchesHeader(cell, NAME_HEADERS) &&
          !matchesHeader(cell, REGISTER_HEADERS)
      )

      const name = possibleNames.find(
        (cell) => /[a-zA-Z]{2,}/.test(cell)
      )

      if (!name) return

      imported.push({
        name,
        registerNumber,
        section: '',
      })
    })

    if (imported.length === 0) {
      throw new Error(
        'Could not identify participant details. Please check that the file contains participant names and register numbers.'
      )
    }

    return imported
  }

  // Import participants from files
  const importParticipants = async (e) => {
    const file = e.target.files?.[0]

    if (!file) return

    setImportMessage('')
    setIsImporting(true)

    try {
      const extension = file.name
        .split('.')
        .pop()
        .toLowerCase()

      let rows

      if (
        ['xlsx', 'xls', 'csv'].includes(extension)
      ) {
        rows = await parseExcelFile(file)
      } else if (extension === 'docx') {
        rows = await parseWordFile(file)
      } else if (extension === 'pdf') {
        rows = await parsePdfFile(file)
      } else if (extension === 'doc') {
        throw new Error(
          'Legacy .doc files are not supported by the current browser parser. Please save this file as .docx and upload it again.'
        )
      } else {
        throw new Error('Unsupported file format.')
      }

      const importedRecords =
        convertRowsToParticipants(rows)

      const existingNumbers = new Set(
        participants.map((p) =>
          String(p.registerNumber || p.collegeId || '')
            .trim()
            .toLowerCase()
        )
      )

      const newParticipants = []
      let skipped = 0

      importedRecords.forEach((record) => {
        const participantName = String(
          record.name || ''
        ).trim()

        const regNumber = String(
          record.registerNumber || ''
        ).trim()

        const participantSection = String(
          record.section || ''
        ).trim()

        // Name and register number are required.
        // Section is optional.
        if (!participantName || !regNumber) {
          skipped++
          return
        }

        const registerKey = regNumber.toLowerCase()

        if (existingNumbers.has(registerKey)) {
          skipped++
          return
        }

        existingNumbers.add(registerKey)

        const now = new Date().toISOString()

        const participant = {
          id: crypto.randomUUID(),
          name: participantName,
          registerNumber: regNumber,
          section: participantSection,
          createdAt: now,
          updatedAt: now,
        }

        newParticipants.push(participant)
      })

      if (newParticipants.length > 0) {
        newParticipants.forEach(
          queueParticipantUpsert
        )

        setParticipants((old) => [
          ...old,
          ...newParticipants,
        ])
      }

      if (newParticipants.length === 0) {
        setImportMessage(
          `No new participants were imported. ${skipped} rows were skipped because they were incomplete or already existed.`
        )
      } else {
        setImportMessage(
          `${newParticipants.length} participants imported successfully. ${skipped} rows skipped.`
        )
      }
    } catch (err) {
      console.error(
        'Participant import error:',
        err
      )

      setImportMessage(
        err.message || 'Unable to read this file.'
      )
    } finally {
      setIsImporting(false)
      e.target.value = ''
    }
  }

  // Delete participant and record deletion for syncing
  const deleteParticipant = (id) => {
    const confirmed = window.confirm(
      'Are you sure you want to delete this participant?'
    )

    if (confirmed) {
      const now = new Date().toISOString()

      addToSyncQueue({
        table: 'participants',
        action: 'delete',
        record: {
          id,
          updated_at: now,
          deleted_at: now,
        },
      })

      setParticipants((old) =>
        old.filter((p) => p.id !== id)
      )
    }
  }

  // Search participants
  const filteredParticipants = participants.filter((p) =>
    [
      p.name,
      p.registerNumber || p.collegeId,
      p.section,
    ]
      .join(' ')
      .toLowerCase()
      .includes(search.toLowerCase())
  )

  return (
    <div>
      {/* Page heading */}
      <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">
            Participants
          </h2>

          <p className="mt-1 text-sm text-slate-500">
            Register and manage your event participants.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label
            className={`flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 ${
              isImporting
                ? 'pointer-events-none opacity-50'
                : ''
            }`}
          >
            <Upload size={18} />

            {isImporting ? 'Importing...' : 'Import File'}

            <input
              type="file"
              accept=".xlsx,.xls,.csv,.pdf,.doc,.docx"
              onChange={importParticipants}
              disabled={isImporting}
              className="hidden"
            />
          </label>

          <button
            onClick={openAddForm}
            className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
          >
            <Plus size={18} />
            Add Participant
          </button>
        </div>
      </div>

      {/* Import message */}
      {importMessage && (
        <div className="mb-5 flex items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-700">
          <p>{importMessage}</p>

          <button
            onClick={() => setImportMessage('')}
            className="shrink-0 rounded p-1 hover:bg-blue-100"
            title="Close message"
          >
            <X size={17} />
          </button>
        </div>
      )}

      {/* Supported formats */}
      <div className="mb-6 rounded-lg border border-blue-100 bg-blue-50 p-4">
        <div className="flex items-center gap-2 text-sm font-semibold text-blue-800">
          <FileSpreadsheet size={18} />
          Supported File Formats
        </div>

        <p className="mt-2 text-sm text-blue-700">
          Import participant details from Excel, CSV, PDF
          and Word documents.
        </p>

        <p className="mt-1 text-xs text-blue-600">
          The importer recognises common student details
          across different document layouts. Section is
          optional. Scanned PDFs and older Word documents
          may require additional processing.
        </p>
      </div>

      {/* Participant count */}
      <div className="mb-6 rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center gap-4">
          <div className="rounded-lg bg-blue-100 p-3 text-blue-600">
            <Users size={25} />
          </div>

          <div>
            <p className="text-sm text-slate-500">
              Total Registered Participants
            </p>

            <h3 className="text-2xl font-bold text-slate-900">
              {participants.length}
            </h3>
          </div>
        </div>
      </div>

      {/* Search */}
      <div className="mb-5 flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <Search size={19} className="text-slate-400" />

        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, register number or section..."
          className="w-full text-sm outline-none"
        />
      </div>

      {/* Participants table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-4">
                  Participant Name
                </th>

                <th className="px-5 py-4">
                  Register Number
                </th>

                <th className="px-5 py-4">
                  Section
                </th>

                <th className="px-5 py-4 text-right">
                  Actions
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {filteredParticipants.map((p) => (
                <tr
                  key={p.id}
                  className="hover:bg-slate-50"
                >
                  <td className="px-5 py-4 font-medium text-slate-800">
                    {p.name}
                  </td>

                  <td className="px-5 py-4 text-slate-500">
                    {p.registerNumber || p.collegeId}
                  </td>

                  <td className="px-5 py-4 text-slate-500">
                    {p.section || '-'}
                  </td>

                  <td className="px-5 py-4">
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => openEditForm(p)}
                        title="Edit"
                        className="rounded-lg p-2 text-blue-600 hover:bg-blue-50"
                      >
                        <Pencil size={17} />
                      </button>

                      <button
                        onClick={() =>
                          deleteParticipant(p.id)
                        }
                        title="Delete"
                        className="rounded-lg p-2 text-red-500 hover:bg-red-50"
                      >
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {filteredParticipants.length === 0 && (
                <tr>
                  <td
                    colSpan="4"
                    className="px-5 py-16 text-center"
                  >
                    <Users
                      className="mx-auto text-slate-300"
                      size={35}
                    />

                    <p className="mt-3 font-semibold text-slate-600">
                      {search
                        ? 'No matching participants'
                        : 'No participants yet'}
                    </p>

                    <p className="mt-1 text-xs text-slate-400">
                      Add participants or import a file to get started.
                    </p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add and edit modal */}
      {showForm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-4">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-6 flex items-center justify-between">
              <div>
                <h3 className="text-xl font-bold text-slate-900">
                  {editingId
                    ? 'Edit Participant'
                    : 'Add Participant'}
                </h3>

                <p className="mt-1 text-sm text-slate-500">
                  Enter the participant details below.
                </p>
              </div>

              <button
                onClick={() => setShowForm(false)}
                className="rounded-lg p-2 hover:bg-slate-100"
              >
                <X size={20} />
              </button>
            </div>

            <form
              onSubmit={saveParticipant}
              className="space-y-4"
            >
              <div>
                <label className="mb-2 block text-sm font-medium">
                  Participant Name *
                </label>

                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter full name"
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Register Number *
                </label>

                <input
                  value={registerNumber}
                  onChange={(e) =>
                    setRegisterNumber(e.target.value)
                  }
                  placeholder="Enter register number"
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium">
                  Section
                </label>

                <input
                  value={section}
                  onChange={(e) => setSection(e.target.value)}
                  placeholder="Example: A, B, C (optional)"
                  className="w-full rounded-lg border border-slate-300 px-4 py-3 text-sm outline-none focus:border-blue-500"
                />
              </div>

              {error && (
                <p className="text-sm text-red-600">
                  {error}
                </p>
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
                  {editingId
                    ? 'Update Participant'
                    : 'Save Participant'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default Participants
