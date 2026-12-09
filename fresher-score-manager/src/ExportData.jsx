
import { useRef, useState } from 'react'
import {
  Download,
  FileSpreadsheet,
  FileText,
  FileJson,
  Upload,
} from 'lucide-react'
import * as XLSX from 'xlsx'
import {
  Document,
  Packer,
  Paragraph,
  HeadingLevel,
} from 'docx'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'

const DATA_KEYS = {
  participants: 'participants',
  teams: 'teams',
  rounds: 'rounds',
  marks: 'marks',
  pendingSyncQueue: 'scoremanager_sync_queue',
}

const SECTIONS = [
  { key: 'participants', title: 'Participants' },
  { key: 'teams', title: 'Teams' },
  { key: 'rounds', title: 'Rounds' },
  { key: 'marks', title: 'Marks' },
  { key: 'pendingSyncQueue', title: 'Pending Sync Queue' },
]

const EXPORT_OPTIONS = [
  { name: 'Excel', format: 'excel', extension: '.xlsx', icon: FileSpreadsheet },
  { name: 'Word', format: 'word', extension: '.docx', icon: FileText },
  { name: 'PDF', format: 'pdf', extension: '.pdf', icon: FileText },
  { name: 'JSON', format: 'json', extension: '.json', icon: FileJson },
]

function readData(key) {
  try {
    const storedData = localStorage.getItem(key)
    if (!storedData) return []

    const parsedData = JSON.parse(storedData)
    return Array.isArray(parsedData) ? parsedData : []
  } catch (error) {
    console.error(`Unable to read ${key}:`, error)
    return []
  }
}

function getAllData() {
  const data = {}

  Object.entries(DATA_KEYS).forEach(([name, storageKey]) => {
    data[name] = readData(storageKey)
  })

  return {
    app: 'ScoreManager',
    exportedAt: new Date().toISOString(),
    data,
  }
}

function getFileName(section, extension) {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-')
  return `ScoreManager_${section}_${timestamp}.${extension}`
}

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')

  link.href = url
  link.download = filename

  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)

  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function formatValue(value) {
  if (value === null || value === undefined) return ''

  if (typeof value === 'object') {
    return JSON.stringify(value)
  }

  return String(value)
}

function prepareRecords(records) {
  return records.map((record) => {
    if (typeof record !== 'object' || record === null) {
      return { value: formatValue(record) }
    }

    return Object.fromEntries(
      Object.entries(record).map(([key, value]) => [
        key,
        formatValue(value),
      ])
    )
  })
}

function getBackupSection(backup, sectionKey) {
  return {
    app: backup.app,
    section: sectionKey,
    exportedAt: backup.exportedAt,
    records: backup.data[sectionKey],
  }
}

// Excel Export
function exportExcel(backup, sectionKey, sectionTitle) {
  const workbook = XLSX.utils.book_new()
  const records = prepareRecords(backup.data[sectionKey])

  const worksheet = XLSX.utils.json_to_sheet(
    records.length > 0
      ? records
      : [{ message: 'No data available' }]
  )

  XLSX.utils.book_append_sheet(workbook, worksheet, sectionTitle)

  const infoSheet = XLSX.utils.json_to_sheet([
    { Field: 'Application', Value: backup.app },
    { Field: 'Section', Value: sectionTitle },
    { Field: 'Exported At', Value: backup.exportedAt },
    { Field: 'Total Records', Value: records.length },
  ])

  XLSX.utils.book_append_sheet(workbook, infoSheet, 'Backup Info')

  XLSX.writeFile(workbook, getFileName(sectionKey, 'xlsx'))
}

// Word Export
async function exportWord(backup, sectionKey, sectionTitle) {
  const records = backup.data[sectionKey]

  const paragraphs = [
    new Paragraph({
      text: `ScoreManager - ${sectionTitle} Backup`,
      heading: HeadingLevel.TITLE,
    }),
    new Paragraph({
      text: `Exported At: ${backup.exportedAt}`,
    }),
    new Paragraph({
      text: `Total Records: ${records.length}`,
    }),
    new Paragraph({ text: '' }),
  ]

  if (records.length === 0) {
    paragraphs.push(new Paragraph({ text: 'No data available.' }))
  } else {
    records.forEach((record, index) => {
      paragraphs.push(
        new Paragraph({
          text: `Record ${index + 1}`,
          heading: HeadingLevel.HEADING_1,
        })
      )

      paragraphs.push(
        new Paragraph({
          text: JSON.stringify(record, null, 2),
        })
      )

      paragraphs.push(new Paragraph({ text: '' }))
    })
  }

  const document = new Document({
    sections: [{ children: paragraphs }],
  })

  const blob = await Packer.toBlob(document)

  downloadBlob(blob, getFileName(sectionKey, 'docx'))
}

// PDF Export
function exportPDF(backup, sectionKey, sectionTitle) {
  const pdf = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4',
  })

  const records = prepareRecords(backup.data[sectionKey])

  pdf.setFontSize(18)
  pdf.text(`ScoreManager - ${sectionTitle} Backup`, 14, 18)

  pdf.setFontSize(9)
  pdf.text(`Exported At: ${backup.exportedAt}`, 14, 25)
  pdf.text(`Total Records: ${records.length}`, 14, 31)

  if (records.length === 0) {
    pdf.setFontSize(11)
    pdf.text('No data available.', 14, 42)
  } else {
    const headers = [
      ...new Set(records.flatMap((record) => Object.keys(record))),
    ]

    autoTable(pdf, {
      startY: 38,
      head: [headers],
      body: records.map((record) =>
        headers.map((header) => record[header] ?? '')
      ),
      styles: {
        fontSize: 7,
        cellPadding: 2,
        overflow: 'linebreak',
      },
      headStyles: {
        fontSize: 8,
      },
      margin: { left: 14, right: 14 },
    })
  }

  pdf.save(getFileName(sectionKey, 'pdf'))
}

// JSON Export
function exportJSON(backup, sectionKey) {
  const sectionBackup = getBackupSection(backup, sectionKey)

  const blob = new Blob(
    [JSON.stringify(sectionBackup, null, 2)],
    { type: 'application/json' }
  )

  downloadBlob(blob, getFileName(sectionKey, 'json'))
}

// Export one section
async function exportSection(backup, sectionKey, sectionTitle, format) {
  if (format === 'excel') {
    exportExcel(backup, sectionKey, sectionTitle)
  } else if (format === 'word') {
    await exportWord(backup, sectionKey, sectionTitle)
  } else if (format === 'pdf') {
    exportPDF(backup, sectionKey, sectionTitle)
  } else if (format === 'json') {
    exportJSON(backup, sectionKey)
  }
}

// Export all sections
async function exportAll(backup, format) {
  if (format === 'excel') {
    const workbook = XLSX.utils.book_new()

    SECTIONS.forEach(({ key, title }) => {
      const records = prepareRecords(backup.data[key])

      const worksheet = XLSX.utils.json_to_sheet(
        records.length > 0
          ? records
          : [{ message: 'No data available' }]
      )

      XLSX.utils.book_append_sheet(workbook, worksheet, title)
    })

    const infoSheet = XLSX.utils.json_to_sheet([
      { Field: 'Application', Value: backup.app },
      { Field: 'Exported At', Value: backup.exportedAt },
    ])

    XLSX.utils.book_append_sheet(workbook, infoSheet, 'Backup Info')

    XLSX.writeFile(workbook, getFileName('All_Data', 'xlsx'))
  } else if (format === 'word') {
    const paragraphs = [
      new Paragraph({
        text: 'ScoreManager - Complete Data Backup',
        heading: HeadingLevel.TITLE,
      }),
      new Paragraph({
        text: `Exported At: ${backup.exportedAt}`,
      }),
    ]

    SECTIONS.forEach(({ key, title }) => {
      const records = backup.data[key]

      paragraphs.push(
        new Paragraph({
          text: `${title} (${records.length})`,
          heading: HeadingLevel.HEADING_1,
        })
      )

      if (records.length === 0) {
        paragraphs.push(new Paragraph({ text: 'No data available.' }))
      } else {
        records.forEach((record, index) => {
          paragraphs.push(
            new Paragraph({
              text: `Record ${index + 1}`,
              heading: HeadingLevel.HEADING_2,
            })
          )

          paragraphs.push(
            new Paragraph({
              text: JSON.stringify(record, null, 2),
            })
          )
        })
      }
    })

    const document = new Document({
      sections: [{ children: paragraphs }],
    })

    const blob = await Packer.toBlob(document)
    downloadBlob(blob, getFileName('All_Data', 'docx'))
  } else if (format === 'pdf') {
    const pdf = new jsPDF({
      orientation: 'landscape',
      unit: 'mm',
      format: 'a4',
    })

    SECTIONS.forEach(({ key, title }, index) => {
      if (index > 0) pdf.addPage()

      const records = prepareRecords(backup.data[key])

      pdf.setFontSize(13)
      pdf.text(`${title} (${records.length})`, 14, 18)

      if (records.length === 0) {
        pdf.setFontSize(10)
        pdf.text('No data available.', 14, 28)
        return
      }

      const headers = [
        ...new Set(records.flatMap((record) => Object.keys(record))),
      ]

      autoTable(pdf, {
        startY: 24,
        head: [headers],
        body: records.map((record) =>
          headers.map((header) => record[header] ?? '')
        ),
        styles: {
          fontSize: 7,
          cellPadding: 2,
          overflow: 'linebreak',
        },
        headStyles: { fontSize: 8 },
        margin: { left: 14, right: 14 },
      })
    })

    pdf.save(getFileName('All_Data', 'pdf'))
  } else if (format === 'json') {
    const blob = new Blob(
      [JSON.stringify(backup, null, 2)],
      { type: 'application/json' }
    )

    downloadBlob(blob, getFileName('All_Data', 'json'))
  }
}

// Validate and restore a JSON backup
function parseRestoreFile(backupFile) {
  if (
    !backupFile ||
    typeof backupFile !== 'object' ||
    backupFile.app !== 'ScoreManager'
  ) {
    throw new Error('This is not a valid ScoreManager backup.')
  }

  // Complete backup
  if (
    backupFile.data &&
    typeof backupFile.data === 'object' &&
    !Array.isArray(backupFile.data)
  ) {
    const restoreData = {}

    Object.keys(DATA_KEYS).forEach((key) => {
      if (!Array.isArray(backupFile.data[key])) {
        throw new Error(`Invalid or missing ${key} data.`)
      }

      restoreData[key] = backupFile.data[key]
    })

    return restoreData
  }

  // Individual section backup
  const validSection = SECTIONS.find(
    (section) => section.key === backupFile.section
  )

  if (validSection && Array.isArray(backupFile.records)) {
    return {
      [validSection.key]: backupFile.records,
    }
  }

  throw new Error('Backup file format is invalid.')
}

export default function ExportData() {
  const [status, setStatus] = useState('')
  const [exporting, setExporting] = useState('')
  const fileInputRef = useRef(null)

  const backup = getAllData()

  const totalRecords = Object.values(backup.data).reduce(
    (total, records) => total + records.length,
    0
  )

  const handleExport = async (sectionKey, sectionTitle, format) => {
    const exportId = `${sectionKey}-${format}`

    setStatus('')
    setExporting(exportId)

    try {
      const latestBackup = getAllData()

      await exportSection(
        latestBackup,
        sectionKey,
        sectionTitle,
        format
      )

      setStatus(
        `${sectionTitle} exported successfully as ${format.toUpperCase()}.`
      )
    } catch (error) {
      console.error('Export failed:', error)
      setStatus('Export failed. Please try again.')
    } finally {
      setExporting('')
    }
  }

  const handleExportAll = async (format) => {
    const exportId = `all-${format}`

    setStatus('')
    setExporting(exportId)

    try {
      const latestBackup = getAllData()
      await exportAll(latestBackup, format)

      setStatus(
        `All data exported successfully as ${format.toUpperCase()}.`
      )
    } catch (error) {
      console.error('Export failed:', error)
      setStatus('Export failed. Please try again.')
    } finally {
      setExporting('')
    }
  }

  // Restore backup
  const handleRestore = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return

    setStatus('')

    try {
      if (!file.name.toLowerCase().endsWith('.json')) {
        throw new Error('Please select a JSON backup file.')
      }

      const fileText = await file.text()
      const backupFile = JSON.parse(fileText)
      const restoreData = parseRestoreFile(backupFile)

      const sectionNames = Object.keys(restoreData)
        .map((key) =>
          SECTIONS.find((section) => section.key === key)?.title
        )
        .filter(Boolean)
        .join(', ')

      const confirmed = window.confirm(
        `Restore the following data?\n\n${sectionNames}\n\nExisting data in these sections will be replaced. Please make sure you have a backup first.`
      )

      if (!confirmed) {
        setStatus('Restore cancelled.')
        return
      }

      // Store previous data for rollback
      const previousData = {}

      Object.keys(restoreData).forEach((key) => {
        previousData[key] = localStorage.getItem(DATA_KEYS[key])
      })

      try {
        // Save restored data
        Object.entries(restoreData).forEach(([key, records]) => {
          localStorage.setItem(
            DATA_KEYS[key],
            JSON.stringify(records)
          )
        })
      } catch (saveError) {
        // Restore previous values if saving fails
        Object.entries(previousData).forEach(([key, value]) => {
          if (value === null) {
            localStorage.removeItem(DATA_KEYS[key])
          } else {
            localStorage.setItem(DATA_KEYS[key], value)
          }
        })

        throw saveError
      }

      // Notify the rest of the application
      Object.keys(restoreData).forEach((key) => {
        if (key !== 'pendingSyncQueue') {
          window.dispatchEvent(new Event(`${key}Updated`))
        }
      })

      if (restoreData.pendingSyncQueue) {
        window.dispatchEvent(new Event('syncQueueUpdated'))
      }

      window.dispatchEvent(new Event('storage'))

      setStatus('Backup restored successfully!')
    } catch (error) {
      console.error('Restore failed:', error)
      setStatus(
        error.message || 'Restore failed. Please check your backup file.'
      )
    } finally {
      event.target.value = ''
    }
  }

  return (
    <div className="mb-6 space-y-6">

      {/* Individual Export Sections */}
      {SECTIONS.map(({ key, title }) => (
        <div
          key={key}
          className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="font-bold text-slate-900">
                Export {title}
              </h3>

              <p className="mt-1 text-sm text-slate-500">
                {backup.data[key].length} records available
              </p>
            </div>

            <div className="rounded-lg bg-blue-50 p-3 text-blue-600">
              <Download size={21} />
            </div>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {EXPORT_OPTIONS.map((option) => {
              const Icon = option.icon
              const exportId = `${key}-${option.format}`

              return (
                <button
                  key={option.format}
                  type="button"
                  disabled={exporting !== ''}
                  onClick={() =>
                    handleExport(key, title, option.format)
                  }
                  className="flex items-center justify-center gap-2 rounded-lg border border-slate-200 px-3 py-3 text-sm font-semibold text-slate-700 transition hover:border-blue-400 hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Icon size={17} />
                  {exporting === exportId ? 'Exporting...' : option.name}
                </button>
              )
            })}
          </div>
        </div>
      ))}

      {/* Export All Data */}
      <div className="rounded-xl border border-blue-200 bg-white p-6 shadow-sm">
        <div>
          <h3 className="font-bold text-slate-900">
            Export All Data
          </h3>

          <p className="mt-1 text-sm text-slate-500">
            Download a complete backup of all application data.
          </p>
        </div>

        <div className="mt-4 rounded-lg bg-slate-50 p-4">
          <p className="text-lg font-bold text-slate-900">
            {totalRecords} total records
          </p>

          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {SECTIONS.map(({ key, title }) => (
              <div key={key}>
                <p className="text-lg font-bold text-slate-900">
                  {backup.data[key].length}
                </p>
                <p className="text-xs text-slate-500">{title}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {EXPORT_OPTIONS.map((option) => {
            const Icon = option.icon
            const exportId = `all-${option.format}`

            return (
              <button
                key={option.format}
                type="button"
                disabled={exporting !== ''}
                onClick={() => handleExportAll(option.format)}
                className="flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Icon size={17} />
                {exporting === exportId ? 'Exporting...' : option.name}
              </button>
            )
          })}
        </div>
      </div>

      {/* Import / Restore Backup */}
      <div className="rounded-xl border border-emerald-200 bg-white p-6 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-emerald-50 p-3 text-emerald-600">
            <Upload size={22} />
          </div>

          <div>
            <h3 className="font-bold text-slate-900">
              Import / Restore Backup
            </h3>

            <p className="mt-1 text-sm text-slate-500">
              Restore a complete backup or an individual category from a JSON file.
            </p>
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={handleRestore}
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="mt-5 flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700"
        >
          <Upload size={18} />
          Choose JSON Backup
        </button>

        <p className="mt-3 text-xs leading-5 text-slate-500">
          Restoring replaces the selected local data. Always keep a separate
          backup before restoring. This feature restores data in this browser only.
        </p>
      </div>

      {status && (
        <p
          className="rounded-lg bg-slate-100 p-3 text-sm text-slate-700"
          role="status"
        >
          {status}
        </p>
      )}

      <p className="text-xs leading-5 text-slate-500">
        Exports include data currently saved in this browser.
        Pending offline changes are included in their own section
        and in the complete backup. Supabase data from other devices
        is not downloaded yet. Exporting does not modify your data.
      </p>
    </div>
  )
}
