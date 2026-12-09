
import { useEffect, useState, useCallback } from 'react'
import {
  LayoutDashboard,
  Users,
  UserRound,
  Trophy,
  ClipboardList,
  Settings,
  LogOut,
  Bell,
  Search,
  Plus,
  ArrowUpRight,
  Medal,
  Menu,
  X,
  Trash2,
  AlertTriangle,
  Database,
  Loader2,
} from 'lucide-react'

import { supabase } from './supabase'
import Auth from './Auth'
import SyncStatus from './SyncStatus'

import Participants from './Participants'
import Teams from './Teams'
import Rounds from './Rounds'
import MarksEntry from './MarksEntry'
import Leaderboard from './Leaderboard'
import ExportData from './ExportData'

const navigation = [
  { name: 'Dashboard', icon: LayoutDashboard },
  { name: 'Participants', icon: UserRound },
  { name: 'Teams', icon: Users },
  { name: 'Rounds', icon: ClipboardList },
  { name: 'Marks Entry', icon: Medal },
  { name: 'Leaderboard', icon: Trophy },
]

function App() {
  const [user, setUser] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [logoutError, setLogoutError] = useState('')

  const [activePage, setActivePage] = useState('Dashboard')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [showClearConfirmation, setShowClearConfirmation] = useState(false)

  const [participants, setParticipants] = useState([])
  const [teams, setTeams] = useState([])
  const [rounds, setRounds] = useState([])
  const [marks, setMarks] = useState([])

  // Check the Supabase login session
  useEffect(() => {
    let mounted = true

    const checkSession = async () => {
      const { data, error } = await supabase.auth.getSession()

      if (mounted) {
        if (error) {
          console.error('Session error:', error.message)
        }

        setUser(data?.session?.user ?? null)
        setAuthLoading(false)
      }
    }

    checkSession()

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      setAuthLoading(false)
    })

    return () => {
      mounted = false
      subscription.unsubscribe()
    }
  }, [])

  // Logout
  const handleLogout = async () => {
    setLogoutError('')

    const { error } = await supabase.auth.signOut()

    if (error) {
      setLogoutError(error.message)
    } else {
      setActivePage('Dashboard')
    }
  }

  // Safely read data from localStorage
  const refreshDashboard = useCallback(() => {
    const readData = (key) => {
      try {
        const data = JSON.parse(localStorage.getItem(key))
        return Array.isArray(data) ? data : []
      } catch {
        return []
      }
    }

    setParticipants(readData('participants'))
    setTeams(readData('teams'))
    setRounds(readData('rounds'))
    setMarks(readData('marks'))
  }, [])

  // Load dashboard data and listen for updates
  useEffect(() => {
    if (!user) return

    refreshDashboard()

    const handleDataChange = () => {
      refreshDashboard()
    }

    window.addEventListener('storage', handleDataChange)
    window.addEventListener('focus', handleDataChange)
    window.addEventListener('roundsUpdated', handleDataChange)
    window.addEventListener('marksUpdated', handleDataChange)
    window.addEventListener('participantsUpdated', handleDataChange)
    window.addEventListener('teamsUpdated', handleDataChange)
    window.addEventListener('appDataCleared', handleDataChange)

    return () => {
      window.removeEventListener('storage', handleDataChange)
      window.removeEventListener('focus', handleDataChange)
      window.removeEventListener('roundsUpdated', handleDataChange)
      window.removeEventListener('marksUpdated', handleDataChange)
      window.removeEventListener('participantsUpdated', handleDataChange)
      window.removeEventListener('teamsUpdated', handleDataChange)
      window.removeEventListener('appDataCleared', handleDataChange)
    }
  }, [refreshDashboard, user])

  useEffect(() => {
    if (activePage === 'Dashboard' && user) {
      refreshDashboard()
    }
  }, [activePage, refreshDashboard, user])

  const navigateTo = (page) => {
    setActivePage(page)
    setSidebarOpen(false)
  }

  // Clear all application data
  const handleClearAllData = () => {
    const dataKeys = [
      'participants',
      'teams',
      'rounds',
      'marks',
    ]

    dataKeys.forEach((key) => {
      localStorage.removeItem(key)
    })

    window.dispatchEvent(new Event('appDataCleared'))
    window.dispatchEvent(new Event('participantsUpdated'))
    window.dispatchEvent(new Event('teamsUpdated'))
    window.dispatchEvent(new Event('roundsUpdated'))
    window.dispatchEvent(new Event('marksUpdated'))

    refreshDashboard()

    setShowClearConfirmation(false)
    setActivePage('Dashboard')
  }

  const stats = [
    {
      title: 'Total Participants',
      value: participants.length,
      subtitle: 'Registered participants',
      icon: UserRound,
      color: 'bg-blue-100 text-blue-600',
    },
    {
      title: 'Total Teams',
      value: teams.length,
      subtitle: 'Teams created',
      icon: Users,
      color: 'bg-purple-100 text-purple-600',
    },
    {
      title: 'Total Rounds',
      value: rounds.length,
      subtitle: 'Rounds configured',
      icon: ClipboardList,
      color: 'bg-orange-100 text-orange-600',
    },
    {
      title: 'Scores Entered',
      value: marks.length,
      subtitle: 'Marks records saved',
      icon: Medal,
      color: 'bg-green-100 text-green-600',
    },
  ]

  const quickActions = [
    {
      title: 'Add Participants',
      desc: 'Register new freshers',
      icon: UserRound,
      page: 'Participants',
    },
    {
      title: 'Create Teams',
      desc: 'Organize group members',
      icon: Users,
      page: 'Teams',
    },
    {
      title: 'Manage Rounds',
      desc: 'Configure event rounds',
      icon: ClipboardList,
      page: 'Rounds',
    },
    {
      title: 'Enter Marks',
      desc: 'Record participant scores',
      icon: Medal,
      page: 'Marks Entry',
    },
  ]

  const recentActivities = [...marks]
    .sort(
      (a, b) =>
        new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0)
    )
    .slice(0, 5)

  const userInitial = user?.email?.charAt(0).toUpperCase() || 'A'

  // Show loading screen while checking login
  if (authLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        <div className="text-center">
          <Loader2 size={38} className="mx-auto animate-spin text-blue-400" />
          <p className="mt-4 text-sm text-slate-300">
            Checking your login...
          </p>
        </div>
      </div>
    )
  }

  // Show login page when user is not logged in
  if (!user) {
    return <Auth />
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-800">

      {/* Mobile Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-slate-950 text-white transition-transform duration-300 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        } lg:translate-x-0`}
      >
        <div className="flex h-20 items-center justify-between border-b border-slate-800 px-6">
          <div>
            <h1 className="text-xl font-bold tracking-tight">
              Score<span className="text-blue-400">Manager.</span>
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Fresher's Event
            </p>
          </div>

          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden"
          >
            <X size={22} />
          </button>
        </div>

        {/* Navigation */}
        <div className="px-4 py-6">
          <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Main Menu
          </p>

          <nav className="space-y-1">
            {navigation.map((item) => {
              const Icon = item.icon
              const active = activePage === item.name

              return (
                <button
                  key={item.name}
                  onClick={() => navigateTo(item.name)}
                  className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm font-medium transition ${
                    active
                      ? 'bg-blue-600 text-white shadow-lg shadow-blue-950/30'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  <Icon size={19} />
                  {item.name}
                </button>
              )
            })}
          </nav>
        </div>

        {/* User Profile */}
        <div className="mt-auto border-t border-slate-800 p-4">
          <button
            onClick={() => navigateTo('Settings')}
            className={`flex w-full items-center gap-3 rounded-lg px-3 py-3 text-sm transition ${
              activePage === 'Settings'
                ? 'bg-blue-600 text-white'
                : 'text-slate-400 hover:bg-slate-800 hover:text-white'
            }`}
          >
            <Settings size={19} />
            Settings
          </button>

          <div className="mt-4 flex items-center gap-3 rounded-lg bg-slate-900 p-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-600 font-bold">
              {userInitial}
            </div>

            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">
                Event Admin
              </p>
              <p className="truncate text-xs text-slate-400">
                {user.email}
              </p>
            </div>

            <button
              onClick={handleLogout}
              title="Logout"
              className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <LogOut size={18} />
            </button>
          </div>

          {logoutError && (
            <p className="mt-2 text-xs text-red-400">
              {logoutError}
            </p>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <main className="min-h-screen lg:ml-64">

        {/* Header */}
        <header className="sticky top-0 z-30 flex h-20 items-center justify-between border-b border-slate-200 bg-white px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(true)}
              className="rounded-lg p-2 hover:bg-slate-100 lg:hidden"
            >
              <Menu size={22} />
            </button>

            <div>
              <h2 className="text-lg font-bold">{activePage}</h2>

              <p className="hidden text-xs text-slate-500 sm:block">
                Fresher's Event Score Management
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <SyncStatus />

            <button className="rounded-full border border-slate-200 p-2 text-slate-500 hover:bg-slate-50">
              <Bell size={19} />
            </button>

            <div className="hidden h-9 w-9 items-center justify-center rounded-full bg-blue-100 font-bold text-blue-700 sm:flex">
              {userInitial}
            </div>
          </div>
        </header>

        {/* Page Content */}
        <div className="p-5 sm:p-8">

          {/* Dashboard */}
          {activePage === 'Dashboard' && (
            <>
              <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-2xl font-bold text-slate-900">
                    Welcome, Admin!
                  </h2>

                  <p className="mt-1 text-sm text-slate-500">
                    Manage participants, teams and event scores.
                  </p>
                </div>

                <button
                  onClick={() => navigateTo('Participants')}
                  className="flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-blue-200 hover:bg-blue-700"
                >
                  <Plus size={18} />
                  Add Participant
                </button>
              </div>

              {/* Statistics */}
              <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-4">
                {stats.map((stat) => {
                  const Icon = stat.icon

                  return (
                    <div
                      key={stat.title}
                      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
                    >
                      <div className="flex items-center justify-between">
                        <div className={`rounded-lg p-3 ${stat.color}`}>
                          <Icon size={22} />
                        </div>

                        <ArrowUpRight
                          size={18}
                          className="text-slate-300"
                        />
                      </div>

                      <h3 className="mt-5 text-3xl font-bold text-slate-900">
                        {stat.value}
                      </h3>

                      <p className="mt-1 text-sm font-medium text-slate-700">
                        {stat.title}
                      </p>

                      <p className="mt-1 text-xs text-slate-400">
                        {stat.subtitle}
                      </p>
                    </div>
                  )
                })}
              </div>

              {/* Quick Actions */}
              <div className="mt-8">
                <h3 className="mb-4 text-lg font-bold text-slate-900">
                  Quick Actions
                </h3>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
                  {quickActions.map((action) => {
                    const Icon = action.icon

                    return (
                      <button
                        key={action.title}
                        onClick={() => navigateTo(action.page)}
                        className="flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-5 text-left transition hover:-translate-y-1 hover:border-blue-300 hover:shadow-md"
                      >
                        <div className="rounded-lg bg-blue-50 p-3 text-blue-600">
                          <Icon size={22} />
                        </div>

                        <div>
                          <p className="font-semibold text-slate-800">
                            {action.title}
                          </p>

                          <p className="mt-1 text-xs text-slate-500">
                            {action.desc}
                          </p>
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              {/* Recent Activity */}
              <div className="mt-8 rounded-xl border border-slate-200 bg-white p-6">
                <div className="flex items-center justify-between">
                  <h3 className="font-bold text-slate-900">
                    Recent Score Activity
                  </h3>

                  <span className="text-xs text-slate-400">
                    Latest updates
                  </span>
                </div>

                {recentActivities.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center">
                    <div className="rounded-full bg-slate-100 p-4 text-slate-400">
                      <Search size={26} />
                    </div>

                    <p className="mt-4 font-semibold text-slate-700">
                      No activity yet
                    </p>

                    <p className="mt-1 text-sm text-slate-400">
                      Score entries will appear here once you start recording marks.
                    </p>
                  </div>
                ) : (
                  <div className="mt-4 divide-y">
                    {recentActivities.map((activity) => (
                      <div
                        key={activity.id}
                        className="flex flex-wrap items-center justify-between gap-3 py-4"
                      >
                        <div>
                          <p className="font-medium text-slate-800">
                            {activity.entityName}
                          </p>
                          <p className="mt-1 text-xs text-slate-500">
                            {activity.roundName} • {activity.entityType}
                          </p>
                        </div>

                        <p className="font-semibold text-blue-600">
                          {activity.marks} / {activity.maxMarks}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {activePage === 'Participants' && <Participants />}
          {activePage === 'Teams' && <Teams />}
          {activePage === 'Rounds' && <Rounds />}
          {activePage === 'Marks Entry' && <MarksEntry />}
          {activePage === 'Leaderboard' && <Leaderboard />}

          {/* Settings */}
          {activePage === 'Settings' && (
            <div className="mx-auto max-w-3xl">

              <div className="mb-8">
                <h2 className="text-2xl font-bold text-slate-900">
                  Application Settings
                </h2>
                <p className="mt-2 text-sm text-slate-500">
                  Manage your event application and stored data.
                </p>
              </div>

              {/* Data Overview */}
              <div className="mb-6 rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-blue-50 p-3 text-blue-600">
                    <Database size={23} />
                  </div>
                  <div>
                    <h3 className="font-bold text-slate-900">
                      Stored Application Data
                    </h3>
                    <p className="text-sm text-slate-500">
                      Current data saved in this browser.
                    </p>
                  </div>
                </div>

                <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
                  {[
                    { label: 'Participants', value: participants.length },
                    { label: 'Teams', value: teams.length },
                    { label: 'Rounds', value: rounds.length },
                    { label: 'Marks', value: marks.length },
                  ].map((item) => (
                    <div
                      key={item.label}
                      className="rounded-lg bg-slate-50 p-4"
                    >
                      <p className="text-2xl font-bold text-slate-900">
                        {item.value}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {item.label}
                      </p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Export All Data */}
              <ExportData />

              {/* Danger Zone */}
              <div className="rounded-xl border border-red-200 bg-white p-6 shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="rounded-lg bg-red-50 p-3 text-red-600">
                    <AlertTriangle size={23} />
                  </div>

                  <div>
                    <h3 className="font-bold text-red-700">
                      Danger Zone
                    </h3>
                    <p className="mt-1 text-sm text-slate-500">
                      Permanently remove all event data from this browser.
                    </p>
                  </div>
                </div>

                <div className="mt-5 rounded-lg bg-red-50 p-4">
                  <p className="text-sm font-semibold text-red-800">
                    This action will delete:
                  </p>

                  <ul className="mt-3 space-y-2 text-sm text-red-700">
                    <li>• All registered participants</li>
                    <li>• All created teams and team assignments</li>
                    <li>• All configured rounds and their statuses</li>
                    <li>• All entered marks and scores</li>
                    <li>• All leaderboard results based on this data</li>
                  </ul>
                </div>

                <button
                  onClick={() => setShowClearConfirmation(true)}
                  className="mt-5 flex items-center gap-2 rounded-lg bg-red-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-red-700"
                >
                  <Trash2 size={18} />
                  Clear All Data
                </button>
              </div>
            </div>
          )}

        </div>
      </main>

      {/* Clear Data Confirmation Modal */}
      {showClearConfirmation && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">

            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-red-100 text-red-600">
              <AlertTriangle size={28} />
            </div>

            <h2 className="mt-5 text-xl font-bold text-slate-900">
              Clear all application data?
            </h2>

            <p className="mt-3 text-sm leading-6 text-slate-500">
              Are you sure you want to delete all participants, teams,
              rounds and marks? This action cannot be undone.
            </p>

            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                onClick={() => setShowClearConfirmation(false)}
                className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>

              <button
                onClick={handleClearAllData}
                className="flex items-center justify-center gap-2 rounded-lg bg-red-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-700"
              >
                <Trash2 size={17} />
                Yes, Delete Everything
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  )
}

export default App
