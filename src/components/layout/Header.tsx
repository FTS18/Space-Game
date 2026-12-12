'use client';

import React, { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAuth } from '../../hooks/useAuth';
import { allGames } from '../../lib/games';
import { useRadio } from '../providers/RadioProvider';
import { SidebarRadioDock } from './RadioDock';

const STORAGE_COLLAPSED = 'finixx_sidebar_collapsed';

export default function Header(): React.JSX.Element {
  const pathname = usePathname();
  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileGamesOpen, setMobileGamesOpen] = useState(false);
  const [mobileSearch, setMobileSearch] = useState('');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const { user } = useAuth();
  const { isPlaying, setDrawerOpen } = useRadio();

  const isHomeActive = pathname === '/';
  const isLoginActive = pathname === '/login';
  const isAppStoreActive = pathname === '/appstore';
  const isLeaderboardActive = pathname === '/leaderboard';

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved = localStorage.getItem(STORAGE_COLLAPSED) === 'true';
    setSidebarCollapsed(saved);
    document.body.classList.toggle('sidebar-collapsed', saved);
  }, []);

  useEffect(() => {
    setMobileGamesOpen(false);
    setSearchQuery('');
  }, [pathname]);

  const toggleSidebarCollapsed = () => {
    const next = !sidebarCollapsed;
    setSidebarCollapsed(next);
    document.body.classList.toggle('sidebar-collapsed', next);
    try {
      localStorage.setItem(STORAGE_COLLAPSED, String(next));
    } catch {
      // ignore storage failure
    }
  };

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return allGames.filter(
      (g) => g.title.toLowerCase().includes(q) || g.badge.toLowerCase().includes(q)
    );
  }, [searchQuery]);

  const mobileFilteredGames = useMemo(() => {
    const q = mobileSearch.trim().toLowerCase();
    if (!q) return allGames;
    return allGames.filter(
      (g) => g.title.toLowerCase().includes(q) || g.badge.toLowerCase().includes(q)
    );
  }, [mobileSearch]);

  return (
    <>
      {sidebarCollapsed && (
        <button
          type="button"
          className="desktop-sidebar-expand-btn"
          onClick={toggleSidebarCollapsed}
          aria-label="Expand Navigation Sidebar"
        >
          <i className="fas fa-bars" /> MENU
        </button>
      )}

      {/* 1. DESKTOP SIDEBAR NAVIGATION (width > 900px) */}
      <aside className="nav-sidebar">
        <div className="logo-container">
          <Link
            href="/"
            style={{ display: 'flex', alignItems: 'center', textDecoration: 'none', gap: '8px' }}
          >
            <div
              style={{
                width: '24px',
                height: '24px',
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  top: '0',
                  width: 0,
                  height: 0,
                  borderLeft: '4px solid transparent',
                  borderRight: '4px solid transparent',
                  borderBottom: '7px solid #dfc06f',
                }}
              />
              <div style={{ position: 'absolute', bottom: '0', width: '7px', height: '7px' }}>
                <div style={{ position: 'absolute', width: '7px', height: '2px', background: '#dfc06f', top: '2.5px', transform: 'rotate(45deg)' }} />
                <div style={{ position: 'absolute', width: '7px', height: '2px', background: '#dfc06f', top: '2.5px', transform: 'rotate(-45deg)' }} />
              </div>
              <div
                style={{
                  position: 'absolute',
                  right: '0',
                  width: '7px',
                  height: '7px',
                  borderRadius: '50%',
                  border: '2px solid #dfc06f',
                  boxSizing: 'border-box',
                }}
              />
              <div
                style={{
                  position: 'absolute',
                  left: '0',
                  width: '7px',
                  height: '7px',
                  border: '2px solid #dfc06f',
                  boxSizing: 'border-box',
                }}
              />
            </div>
            <span
              style={{
                fontFamily: "'Space Grotesk', sans-serif",
                fontWeight: 900,
                fontSize: '24px',
                color: '#dfc06f',
                letterSpacing: '2.5px',
              }}
            >
              FINIXX
            </span>
          </Link>
          <button
            type="button"
            className="sidebar-collapse-btn"
            onClick={toggleSidebarCollapsed}
            title="Collapse Sidebar (Cinema Mode)"
            aria-label="Collapse Sidebar"
          >
            <i className="fas fa-chevron-left" />
          </button>
        </div>

        {/* Live Search + Autocomplete */}
        <div className="search-container">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const trimmed = searchQuery.trim().slice(0, 64);
              if (!trimmed) return;
              const match = allGames.find((g) => g.title.toLowerCase().includes(trimmed.toLowerCase()));
              setSearchQuery('');
              router.push(match ? match.link : '/appstore');
            }}
          >
            <input
              type="text"
              placeholder="Search games..."
              maxLength={64}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') setSearchQuery('');
              }}
              aria-label="Search games"
            />
          </form>

          {searchResults.length > 0 && (
            <div className="sidebar-search-results" role="listbox">
              {searchResults.map((game) => (
                <Link
                  key={game.id}
                  href={game.link}
                  className="sidebar-search-item"
                  onClick={() => setSearchQuery('')}
                >
                  <span>{game.title}</span>
                  <small>{game.badge}</small>
                </Link>
              ))}
            </div>
          )}
        </div>

        <nav className="menu-links">
          <Link href="/" className={isHomeActive ? 'active' : ''}>
            <i className="fas fa-gamepad" style={{ marginRight: '10px' }} />Home
          </Link>

          <Link href="/leaderboard" className={isLeaderboardActive ? 'active' : ''}>
            <i className="fas fa-trophy" style={{ marginRight: '10px' }} />Rankings
          </Link>

          <Link href="/appstore" className={isAppStoreActive ? 'active' : ''}>
            <i className="fas fa-store" style={{ marginRight: '10px' }} />App Store
          </Link>

          {!user && (
            <Link href="/login" className={isLoginActive ? 'active' : ''}>
              <i className="fas fa-user-circle" style={{ marginRight: '10px' }} />Player Login
            </Link>
          )}

          <span className="submenu-title">Games</span>
          {allGames.map((game) => (
            <Link
              key={game.id}
              href={game.link}
              className={pathname === game.link ? 'active' : ''}
            >
              <i className={game.icon} style={{ marginRight: '10px' }} />{game.title}
            </Link>
          ))}

          {user && (
            <>
              <span className="submenu-title">Player Console</span>
              <Link href="/profile" className={pathname === '/profile' ? 'active' : ''}>
                <i className="fas fa-user-astronaut" style={{ marginRight: '10px' }} />Profile
              </Link>
              <Link href="/history" className={pathname === '/history' ? 'active' : ''}>
                <i className="fas fa-history" style={{ marginRight: '10px' }} />Score History
              </Link>
            </>
          )}
        </nav>

        <SidebarRadioDock />
      </aside>

      {/* 2. MOBILE TOP HEADER (width <= 900px) */}
      <header className="mobile-top-header">
        <Link href="/" style={{ display: 'flex', alignItems: 'center', textDecoration: 'none', gap: '6px' }}>
          <div
            style={{
              width: '22px',
              height: '22px',
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <div style={{ position: 'absolute', top: '0', width: 0, height: 0, borderLeft: '4px solid transparent', borderRight: '4px solid transparent', borderBottom: '6px solid #dfc06f' }} />
            <div style={{ position: 'absolute', bottom: '0', width: '6px', height: '6px' }}>
              <div style={{ position: 'absolute', width: '6px', height: '1.5px', background: '#dfc06f', top: '2.25px', transform: 'rotate(45deg)' }} />
              <div style={{ position: 'absolute', width: '6px', height: '1.5px', background: '#dfc06f', top: '2.25px', transform: 'rotate(-45deg)' }} />
            </div>
            <div style={{ position: 'absolute', right: '0', width: '6px', height: '6px', borderRadius: '50%', border: '1.5px solid #dfc06f', boxSizing: 'border-box' }} />
            <div style={{ position: 'absolute', left: '0', width: '6px', height: '6px', border: '1.5px solid #dfc06f', boxSizing: 'border-box' }} />
          </div>
          <span
            style={{
              fontFamily: "'Space Grotesk', sans-serif",
              fontWeight: 900,
              fontSize: '22px',
              color: '#dfc06f',
              letterSpacing: '2px',
            }}
          >
            FINIXX
          </span>
        </Link>
        <button
          type="button"
          className={`mobile-header-radio-pill ${isPlaying ? 'playing' : ''}`}
          onClick={() => setDrawerOpen(true)}
          aria-label="Open Arcade Radio"
        >
          <i className="fas fa-music" /> {isPlaying ? 'ON AIR' : 'RADIO'}
        </button>
      </header>

      {/* 3. MOBILE QUICK GAME SWITCHER SHEET */}
      {mobileGamesOpen && (
        <div
          className="mobile-games-sheet-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMobileGamesOpen(false);
          }}
        >
          <div className="mobile-games-sheet" role="dialog" aria-modal="true" aria-label="Switch Game">
            <div className="mobile-sheet-head">
              <h3>SWITCH CABINET</h3>
              <div className="mobile-sheet-head-actions">
                <Link href="/leaderboard" className="mobile-sheet-ranks-btn" onClick={() => setMobileGamesOpen(false)}>
                  <i className="fas fa-trophy" /> RANKS
                </Link>
                <button type="button" onClick={() => setMobileGamesOpen(false)} aria-label="Close game switcher">
                  CLOSE
                </button>
              </div>
            </div>

            <input
              type="text"
              className="mobile-sheet-search"
              placeholder="Filter games..."
              value={mobileSearch}
              onChange={(e) => setMobileSearch(e.target.value)}
            />

            <div className="mobile-sheet-grid">
              {mobileFilteredGames.map((game) => (
                <Link
                  key={game.id}
                  href={game.link}
                  className={`mobile-sheet-card ${pathname === game.link ? 'active' : ''}`}
                  onClick={() => setMobileGamesOpen(false)}
                >
                  <img src={game.image} alt={game.title} />
                  <div className="mobile-sheet-card-info">
                    <span className="mobile-sheet-card-badge">{game.badge}</span>
                    <strong>{game.title}</strong>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* 4. MOBILE BOTTOM HUD NAVIGATION (width <= 900px) */}
      <nav className="mobile-bottom-hud">
        <Link href="/" className={isHomeActive ? 'active' : ''}>
          <i className="fas fa-house" style={{ fontSize: '16px', marginBottom: '2px' }} />
          <span>Home</span>
        </Link>
        <button
          type="button"
          className={`mobile-hud-tab-btn ${mobileGamesOpen || pathname.startsWith('/games/') ? 'active' : ''}`}
          onClick={() => setMobileGamesOpen((prev) => !prev)}
        >
          <i className="fas fa-gamepad" style={{ fontSize: '16px', marginBottom: '2px' }} />
          <span>Games</span>
        </button>
        <button
          type="button"
          className={`mobile-hud-tab-btn ${isPlaying ? 'playing' : ''}`}
          onClick={() => setDrawerOpen(true)}
        >
          <i className="fas fa-radio" style={{ fontSize: '16px', marginBottom: '2px' }} />
          <span>Radio</span>
        </button>
        <Link href="/appstore" className={isAppStoreActive ? 'active' : ''}>
          <i className="fas fa-store" style={{ fontSize: '16px', marginBottom: '2px' }} />
          <span>Apps</span>
        </Link>
        {user ? (
          <Link href="/profile" className={pathname === '/profile' || pathname === '/history' ? 'active' : ''}>
            <i className="fas fa-user-astronaut" style={{ fontSize: '16px', marginBottom: '2px' }} />
            <span>Profile</span>
          </Link>
        ) : (
          <Link href="/login" className={isLoginActive ? 'active' : ''}>
            <i className="fas fa-user-circle" style={{ fontSize: '16px', marginBottom: '2px' }} />
            <span>Login</span>
          </Link>
        )}
      </nav>
    </>
  );
}
