import { useState } from 'react'
import { NavLink } from 'react-router-dom'
import { useSeasons } from '../../hooks/useResults'
import statuteUrl from '../../assets/statute.pdf?url'
import { buildStartingGrid } from '../../services/startingGrid'

function ChevronIcon({ open }: { open: boolean }) {
  return (
    <svg
      className={`w-3 h-3 transition-transform ${open ? 'rotate-90' : ''}`}
      fill="none"
      stroke="currentColor"
      viewBox="0 0 24 24"
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
    </svg>
  )
}

const linkClass = ({ isActive }: { isActive: boolean }) =>
  `block px-3 py-1.5 rounded text-sm transition-colors ${
    isActive
      ? 'bg-red-900/40 text-red-400 font-medium'
      : 'text-gray-400 hover:text-gray-100 hover:bg-gray-800'
  }`

export function NavTree({ onNavigate }: { onNavigate?: () => void }) {
  const seasons = useSeasons()
  const [openSeasons, setOpenSeasons] = useState<Set<number>>(new Set(seasons.map((s) => s.year)))

  // Current season = latest season that still has upcoming races; otherwise the latest season
  const currentYear =
    seasons.filter((s) => s.events.some((e) => e.upcoming)).map((s) => s.year).sort((a, b) => b - a)[0]
    ?? Math.max(...seasons.map((s) => s.year))

  const nextRaceDate = seasons
    .flatMap((s) => s.events)
    .filter((e) => e.upcoming)
    .map((e) => e.date)
    .sort()[0] ?? null
  const [openDates, setOpenDates] = useState<Set<string>>(new Set())

  function toggleSeason(year: number) {
    setOpenSeasons((prev) => {
      const next = new Set(prev)
      next.has(year) ? next.delete(year) : next.add(year)
      return next
    })
  }

  function toggleDate(date: string) {
    setOpenDates((prev) => {
      const next = new Set(prev)
      next.has(date) ? next.delete(date) : next.add(date)
      return next
    })
  }

  return (
    <nav className="space-y-1 px-2">
      <NavLink to="/total" className={linkClass} onClick={onNavigate}>
        Total Quali Classification
      </NavLink>
      <a
        href={statuteUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="block px-3 py-1.5 rounded text-sm transition-colors text-gray-400 hover:text-gray-100 hover:bg-gray-800"
      >
        Statute 2026
      </a>

      {[...seasons].reverse().map((season) => {
        const isCurrent = season.year === currentYear
        return (
          <div key={season.year}>
            <button
              onClick={() => toggleSeason(season.year)}
              className={`flex items-center gap-2 w-full px-3 py-1.5 rounded text-sm transition-colors ${
                isCurrent
                  ? 'text-white font-semibold hover:bg-gray-800'
                  : 'text-gray-300 hover:text-gray-100 hover:bg-gray-800'
              }`}
            >
              <ChevronIcon open={openSeasons.has(season.year)} />
              <span>{season.year}</span>
              {isCurrent && (
                <span className="ml-auto text-xs font-normal px-1.5 py-0.5 rounded bg-red-900/50 text-red-400">
                  {season.events.some((e) => !e.upcoming) ? 'current' : 'upcoming'}
                </span>
              )}
            </button>

            {openSeasons.has(season.year) && (
              <div className="ml-4 space-y-0.5">
                {isCurrent && (
                  <NavLink
                    to={`/season/${season.year}/classification`}
                    className={linkClass}
                    onClick={onNavigate}
                  >
                    Season Classification
                  </NavLink>
                )}
                {isCurrent && (
                  <NavLink
                    to={`/season/${season.year}/stats`}
                    className={linkClass}
                    onClick={onNavigate}
                  >
                    Stats &amp; Records
                  </NavLink>
                )}
                {season.events.map((event) =>
                  event.upcoming ? (
                    <NavLink
                      key={event.date}
                      to={`/season/${season.year}/${event.date}`}
                      className={({ isActive }) =>
                        `flex items-center gap-2 px-3 py-1.5 rounded text-sm transition-colors ${
                          isActive
                            ? 'bg-red-900/40 text-red-400 font-medium'
                            : event.date === nextRaceDate
                              ? 'text-white font-semibold hover:bg-gray-800'
                              : 'text-gray-600 hover:text-gray-400 hover:bg-gray-800'
                        }`
                      }
                      onClick={onNavigate}
                    >
                      <span>{event.label}</span>
                      {event.date === nextRaceDate && (
                        <span className="ml-auto text-xs font-normal px-1.5 py-0.5 rounded bg-red-900/50 text-red-400">
                          next
                        </span>
                      )}
                    </NavLink>
                  ) : (
                    <div key={event.date}>
                      <button
                        onClick={() => toggleDate(event.date)}
                        className="flex items-center gap-2 w-full px-3 py-1.5 rounded text-sm text-gray-400 hover:text-gray-100 hover:bg-gray-800 transition-colors"
                      >
                        <ChevronIcon open={openDates.has(event.date)} />
                        <span>{event.label}</span>
                      </button>

                      {openDates.has(event.date) && (
                        <div className="ml-4 space-y-0.5">
                          {[
                            { path: 'qualifications', label: 'Qualifications', show: event.sessions.some((s) => s.type === 'qualifications') },
                            { path: 'grid', label: 'Starting Grid', show: buildStartingGrid(event.sessions) !== null },
                            { path: 'race', label: 'Race', show: event.sessions.some((s) => s.type === 'race') },
                          ]
                            .filter(({ show }) => show)
                            .map(({ path, label }) => (
                              <NavLink
                                key={path}
                                to={`/season/${season.year}/${event.date}/${path}`}
                                className={linkClass}
                                onClick={onNavigate}
                              >
                                {label}
                              </NavLink>
                            ))}
                        </div>
                      )}
                    </div>
                  )
                )}
              </div>
            )}
          </div>
        )
      })}
    </nav>
  )
}
