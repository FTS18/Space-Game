'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import { allGames } from '../../lib/games';
import { useAuth } from '../../hooks/useAuth';
import Footer from '../../components/layout/Footer';

interface ScoreRow {
  key: string;
  uid: string | null;
  username: string;
  game: string;
  score: number;
}

const SLUG_TO_GAME = allGames.reduce((acc, game) => {
  const slug = game.link.split('/').pop()!;
  acc[slug] = game;
  return acc;
}, {} as Record<string, (typeof allGames)[number]>);

export default function LeaderboardPage(): React.JSX.Element {
  const { user: currentUser } = useAuth();
  const [selectedGame, setSelectedGame] = useState<string>('all');
  const [loading, setLoading] = useState<boolean>(true);
  const [scoresByGame, setScoresByGame] = useState<Record<string, ScoreRow[]>>({});
  const [fetchError, setFetchError] = useState<string | null>(null);

  const loadRankings = useCallback(async () => {
    if (
      !process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY === 'your_api_key_here'
    ) {
      setLoading(false);
      setFetchError('Firebase leaderboard is not configured in this environment.');
      return;
    }

    try {
      setLoading(true);
      setFetchError(null);
      let snap;
      try {
        snap = await getDocs(query(collection(db, 'scores'), orderBy('score', 'desc'), limit(400)));
      } catch {
        snap = await getDocs(collection(db, 'scores'));
      }

      const bestPerPlayerGame = new Map<string, ScoreRow>();
      snap.forEach((docSnap) => {
        const data = docSnap.data();
        const slug = typeof data.game === 'string' ? data.game : '';
        if (!SLUG_TO_GAME[slug]) return;

        const scoreVal = Math.floor(Number(data.score));
        if (!Number.isFinite(scoreVal) || scoreVal <= 0) return;

        const cleanName =
          typeof data.username === 'string' && data.username.trim()
            ? data.username.trim().slice(0, 64)
            : 'Player';
        const uid = typeof data.uid === 'string' && data.uid ? data.uid : null;
        const playerKey = uid ? `uid:${uid}` : `name:${cleanName.toLowerCase()}`;
        const mapKey = `${slug}:${playerKey}`;
        const prev = bestPerPlayerGame.get(mapKey);

        if (!prev || scoreVal > prev.score) {
          bestPerPlayerGame.set(mapKey, {
            key: mapKey,
            uid,
            username: cleanName,
            game: slug,
            score: scoreVal,
          });
        }
      });

      const grouped: Record<string, ScoreRow[]> = {};
      Object.keys(SLUG_TO_GAME).forEach((slug) => {
        grouped[slug] = [];
      });
      bestPerPlayerGame.forEach((row) => {
        grouped[row.game]?.push(row);
      });
      Object.keys(grouped).forEach((slug) => {
        grouped[slug].sort((a, b) => b.score - a.score);
      });

      setScoresByGame(grouped);
    } catch (err) {
      console.error('Failed to load global rankings:', err);
      setFetchError('Could not load global rankings right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    document.body.classList.remove('disabledScroll');
    loadRankings();
  }, [loadRankings]);

  const gameSlugs = useMemo(() => Object.keys(SLUG_TO_GAME), []);

  return (
    <motion.main
      className="page rankings-page"
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.25, ease: 'easeInOut' }}
    >
      <div className="rankings-container">
        <div className="rankings-header">
          <div>
            <span className="rankings-kicker">GLOBAL ARCADE</span>
            <h1>TROPHY WALL & RANKINGS</h1>
            <p className="rankings-subtitle">
              Best verified high score per player across every Finixx cabinet.
            </p>
          </div>
          <button type="button" className="rankings-refresh-btn" onClick={loadRankings} disabled={loading}>
            <i className="fas fa-rotate-right" /> {loading ? 'LOADING...' : 'REFRESH'}
          </button>
        </div>

        <div className="rankings-filter-bar" role="tablist" aria-label="Filter rankings by game">
          <button
            type="button"
            className={`rankings-filter-pill ${selectedGame === 'all' ? 'active' : ''}`}
            onClick={() => setSelectedGame('all')}
          >
            ALL GAMES
          </button>
          {gameSlugs.map((slug) => (
            <button
              key={slug}
              type="button"
              className={`rankings-filter-pill ${selectedGame === slug ? 'active' : ''}`}
              onClick={() => setSelectedGame(slug)}
            >
              {SLUG_TO_GAME[slug].title}
            </button>
          ))}
        </div>

        {fetchError ? (
          <div className="rankings-empty-card">{fetchError}</div>
        ) : loading ? (
          <div className="rankings-empty-card">LOADING GLOBAL SCORES...</div>
        ) : selectedGame === 'all' ? (
          <div className="rankings-grid">
            {gameSlugs.map((slug) => {
              const game = SLUG_TO_GAME[slug];
              const rows = (scoresByGame[slug] || []).slice(0, 5);
              return (
                <section key={slug} className="rankings-card">
                  <div className="rankings-card-head">
                    <div>
                      <span className="rankings-card-badge">{game.badge}</span>
                      <h2>{game.title}</h2>
                    </div>
                    <Link href={game.link} className="rankings-play-link">
                      PLAY
                    </Link>
                  </div>

                  {rows.length === 0 ? (
                    <div className="rankings-no-scores">No recorded runs yet. Claim #1.</div>
                  ) : (
                    <div className="rankings-rows">
                      {rows.map((entry, idx) => {
                        const isSelf = Boolean(currentUser?.uid && entry.uid === currentUser.uid);
                        return (
                          <div key={entry.key} className={`rankings-row ${isSelf ? 'self' : ''}`}>
                            <span className="rankings-player">
                              <span className="rankings-rank">#{idx + 1}</span>
                              {entry.username}
                              {isSelf && <span className="rankings-you">YOU</span>}
                            </span>
                            <span className="rankings-score">{entry.score}</span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        ) : (
          <section className="rankings-single-card">
            <div className="rankings-card-head">
              <div>
                <span className="rankings-card-badge">{SLUG_TO_GAME[selectedGame].badge}</span>
                <h2>{SLUG_TO_GAME[selectedGame].title} TOP 15</h2>
              </div>
              <Link href={SLUG_TO_GAME[selectedGame].link} className="rankings-play-link">
                PLAY CABINET
              </Link>
            </div>
            {(scoresByGame[selectedGame] || []).length === 0 ? (
              <div className="rankings-no-scores">No recorded runs yet for this game.</div>
            ) : (
              <div className="rankings-rows">
                {(scoresByGame[selectedGame] || []).slice(0, 15).map((entry, idx) => {
                  const isSelf = Boolean(currentUser?.uid && entry.uid === currentUser.uid);
                  return (
                    <div key={entry.key} className={`rankings-row ${isSelf ? 'self' : ''}`}>
                      <span className="rankings-player">
                        <span className="rankings-rank">#{idx + 1}</span>
                        {entry.username}
                        {isSelf && <span className="rankings-you">YOU</span>}
                      </span>
                      <span className="rankings-score">{entry.score}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </div>

      <Footer />
    </motion.main>
  );
}
