'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { motion as framerMotion } from 'framer-motion';
import { collection, getDocs, query, where } from 'firebase/firestore';
import { auth, db } from '../../lib/firebase';
import { allGames } from '../../lib/games';
import Footer from '../../components/layout/Footer';

interface HistoryEntry {
  id: string;
  game: string;
  score: number;
  date: string;
  ms: number;
}

const SLUG_TO_TITLE = allGames.reduce((acc, game) => {
  const slug = game.link.split('/').pop()!;
  acc[slug] = game.title;
  return acc;
}, {} as Record<string, string>);

export default function History(): React.JSX.Element | null {
  const router = useRouter();
  const [user, setUser] = useState<{ uid: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [gameFilter, setGameFilter] = useState<string>('all');

  useEffect(() => {
    document.body.classList.remove('disabledScroll');

    const unsubscribe = auth.onAuthStateChanged((currentUser) => {
      setUser(currentUser);
      if (currentUser) {
        fetchUserHistory(currentUser.uid);
      } else {
        setHistory([]);
        setLoading(false);
        router.replace('/login');
      }
    });
    return () => unsubscribe();
  }, [router]);

  const fetchUserHistory = async (uid: string) => {
    if (
      !process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY === 'your_api_key_here'
    ) {
      setLoading(false);
      return;
    }
    try {
      const q = query(collection(db, 'scores'), where('uid', '==', uid));
      const querySnapshot = await getDocs(q);
      const list: HistoryEntry[] = [];
      querySnapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const ms = data.timestamp?.toMillis ? data.timestamp.toMillis() : 0;
        list.push({
          id: docSnap.id,
          game: String(data.game || ''),
          score: Number(data.score) || 0,
          date: data.timestamp?.toDate
            ? data.timestamp.toDate().toLocaleDateString()
            : new Date().toLocaleDateString(),
          ms,
        });
      });
      list.sort((a, b) => b.ms - a.ms);
      setHistory(list);
    } catch (err) {
      console.error('Error fetching user history:', err);
    } finally {
      setLoading(false);
    }
  };

  const playedGames = useMemo(() => {
    const slugs = Array.from(new Set(history.map((h) => h.game).filter((slug) => SLUG_TO_TITLE[slug])));
    return slugs;
  }, [history]);

  const filteredHistory = useMemo(
    () => (gameFilter === 'all' ? history : history.filter((item) => item.game === gameFilter)),
    [history, gameFilter]
  );

  const personalBest = useMemo(() => {
    if (filteredHistory.length === 0) return 0;
    return filteredHistory.reduce((best, cur) => (cur.score > best ? cur.score : best), 0);
  }, [filteredHistory]);

  if (loading) {
    return (
      <div
        className="cabinet-bg"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          minHeight: '100vh',
          background: '#0e0c15',
        }}
      >
        <div style={{ color: '#dfc06f', fontSize: '28px', fontFamily: "'Jersey 10', sans-serif" }}>
          LOADING SESSIONS...
        </div>
      </div>
    );
  }

  if (!user) return null;

  return (
    <>
      <style
        dangerouslySetInnerHTML={{
          __html: `
        .cabinet-bg {
          display: flex;
          align-items: center;
          justify-content: center;
          min-height: 100vh;
          width: 100%;
          background: #0d0d0d url(/assets/images/backgrounds/13.webp) no-repeat center;
          background-size: cover;
          position: relative;
          overflow-x: hidden;
          box-sizing: border-box;
        }
        .cabinet-bg::before {
          content: " ";
          display: block;
          position: absolute;
          inset: 0;
          background: linear-gradient(rgba(18, 16, 16, 0) 50%, rgba(0, 0, 0, 0.25) 50%), linear-gradient(90deg, rgba(255, 0, 0, 0.06), rgba(0, 255, 0, 0.02), rgba(0, 0, 255, 0.06));
          z-index: 2;
          background-size: 100% 4px, 6px 100%;
          pointer-events: none;
        }
        .cabinet-frame {
          width: 560px;
          max-width: 100%;
          background: rgba(17, 17, 17, 0.94);
          backdrop-filter: blur(10px);
          border: 2px solid #282335;
          position: relative;
          z-index: 10;
          padding: 32px 24px;
          display: flex;
          flex-direction: column;
          align-items: center;
          box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5), inset 0 0 30px rgba(0, 0, 0, 0.9);
          box-sizing: border-box;
        }
        .marquee-title {
          font-family: 'Jersey 10', sans-serif !important;
          font-size: 34px;
          color: #dfc06f;
          text-align: center;
          margin-bottom: 14px;
          letter-spacing: 2.5px;
          text-transform: uppercase;
        }
        .history-summary-row {
          width: 100%;
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 10px;
          margin-bottom: 14px;
        }
        .history-stat-box {
          background: #0e0c15;
          border: 1px solid #282335;
          padding: 8px 12px;
          text-align: center;
        }
        .history-stat-label {
          font-family: 'Poppins', sans-serif;
          font-size: 11px;
          color: #9692a8;
          text-transform: uppercase;
          letter-spacing: 1px;
        }
        .history-stat-val {
          font-family: 'Jersey 10', sans-serif;
          font-size: 26px;
          color: #dfc06f;
        }
        .history-filter-pills {
          width: 100%;
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          margin-bottom: 14px;
        }
        .history-filter-btn {
          background: #0e0c15;
          border: 1px solid #282335;
          color: #9692a8;
          padding: 4px 10px;
          font-family: 'Jersey 10', sans-serif;
          font-size: 15px;
          letter-spacing: 1px;
          cursor: pointer;
          text-transform: uppercase;
        }
        .history-filter-btn.active {
          background: #dfc06f;
          border-color: #dfc06f;
          color: #0e0c15;
        }
        .history-scroll::-webkit-scrollbar { width: 8px; }
        .history-scroll::-webkit-scrollbar-track { background: #0e0c15; }
        .history-scroll::-webkit-scrollbar-thumb { background: #282335; border: 1px solid #0e0c15; }
        .history-scroll::-webkit-scrollbar-thumb:hover { background: #dfc06f; }
      `,
        }}
      />

      <framerMotion.main
        className="cabinet-bg"
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={{ duration: 0.25, ease: 'easeInOut' }}
        style={{
          display: 'flex',
          flexDirection: 'column',
          minHeight: '100vh',
          justifyContent: 'space-between',
          padding: '30px 16px 0 16px',
        }}
      >
        <div style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 0' }}>
          <div className="cabinet-frame">
            <div className="marquee-title">SCORE LOGS</div>

            <div className="history-summary-row">
              <div className="history-stat-box">
                <div className="history-stat-label">Runs Shown</div>
                <div className="history-stat-val">{filteredHistory.length}</div>
              </div>
              <div className="history-stat-box">
                <div className="history-stat-label">Personal Best</div>
                <div className="history-stat-val">{personalBest}</div>
              </div>
            </div>

            {playedGames.length > 0 && (
              <div className="history-filter-pills">
                <button
                  type="button"
                  className={`history-filter-btn ${gameFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setGameFilter('all')}
                >
                  ALL GAMES
                </button>
                {playedGames.map((slug) => (
                  <button
                    key={slug}
                    type="button"
                    className={`history-filter-btn ${gameFilter === slug ? 'active' : ''}`}
                    onClick={() => setGameFilter(slug)}
                  >
                    {SLUG_TO_TITLE[slug] || slug}
                  </button>
                ))}
              </div>
            )}

            {filteredHistory.length === 0 ? (
              <div style={{ textAlign: 'center', margin: '24px 0' }}>
                <p style={{ color: '#9692a8', fontSize: '15px', fontFamily: "'Poppins', sans-serif", marginBottom: '12px' }}>
                  No gameplay logs recorded yet.
                </p>
                <Link href="/" style={{ color: '#dfc06f', fontSize: '20px', letterSpacing: '1px' }}>
                  BROWSE ARCADE CABINETS
                </Link>
              </div>
            ) : (
              <div
                style={{
                  maxHeight: '340px',
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                  width: '100%',
                  paddingRight: '4px',
                }}
                className="history-scroll"
              >
                {filteredHistory.map((item) => (
                  <div
                    key={item.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      background: '#0e0c15',
                      border: '2px solid #282335',
                      padding: '10px 14px',
                      boxSizing: 'border-box',
                    }}
                  >
                    <div style={{ display: 'flex', flexDirection: 'column', textAlign: 'left', gap: '2px' }}>
                      <span style={{ textTransform: 'uppercase', color: '#fff', fontSize: '20px', letterSpacing: '1px' }}>
                        {SLUG_TO_TITLE[item.game] || item.game}
                      </span>
                      <span style={{ fontSize: '12px', color: '#9692a8', fontFamily: "'Poppins', sans-serif" }}>
                        {item.date}
                      </span>
                    </div>
                    <span style={{ color: '#dfc06f', fontSize: '28px', fontWeight: 'bold' }}>{item.score}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
        <Footer />
      </framerMotion.main>
    </>
  );
}
