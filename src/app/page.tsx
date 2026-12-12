'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Footer from '../components/layout/Footer';
import { motion, AnimatePresence } from 'framer-motion';
import { allGames } from '../lib/games';

const featuredGameIds = [0, 1, 2, 3, 4, 5, 6, 7];
const featuredGames = allGames.filter((game) => featuredGameIds.includes(game.id));

export default function Home(): React.JSX.Element {
  const [activeSlide, setActiveSlide] = useState(0);
  const touchStartXRef = useRef<number | null>(null);

  useEffect(() => {
    const cycleInterval = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % featuredGames.length);
    }, 5500);
    return () => clearInterval(cycleInterval);
  }, []);

  const stepSlide = (delta: number) => {
    setActiveSlide((prev) => (prev + delta + featuredGames.length) % featuredGames.length);
  };

  const activeGame = featuredGames[activeSlide];

  return (
    <>
      <div className="ripple" />

      <motion.main
        className="page"
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.98 }}
        transition={{ duration: 0.25, ease: 'easeInOut' }}
      >
        {/* Featured Storefront Showcase */}
        <section className="featured-storefront">
          <div
            className="showcase-banner"
            onTouchStart={(e) => {
              touchStartXRef.current = e.touches[0].clientX;
            }}
            onTouchEnd={(e) => {
              if (touchStartXRef.current === null) return;
              const dx = e.changedTouches[0].clientX - touchStartXRef.current;
              touchStartXRef.current = null;
              if (Math.abs(dx) > 40) {
                stepSlide(dx < 0 ? 1 : -1);
              }
            }}
          >
            <div className="banner-image-container">
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeSlide}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.35, ease: 'easeInOut' }}
                  className="banner-slide"
                  style={{
                    backgroundImage: `url(${activeGame.image})`,
                  }}
                />
              </AnimatePresence>
              <div className="banner-fade-bottom" />
            </div>

            <div className="showcase-details">
              <span className="details-badge">{activeGame.badge}</span>
              <h2>{activeGame.title}</h2>
              <p className="readable-copy">{activeGame.description}</p>
              <div className="showcase-cta-row">
                {activeGame.isComingSoon ? (
                  <button disabled className="play-now-btn disabled">
                    COMING SOON
                  </button>
                ) : (
                  <Link href={activeGame.link} className="play-now-btn">
                    PLAY NOW
                  </Link>
                )}
                <div className="showcase-mobile-controls">
                  <button
                    type="button"
                    className="showcase-arrow-btn"
                    onClick={() => stepSlide(-1)}
                    aria-label="Previous Featured Game"
                  >
                    <i className="fas fa-chevron-left" />
                  </button>
                  <button
                    type="button"
                    className="showcase-arrow-btn"
                    onClick={() => stepSlide(1)}
                    aria-label="Next Featured Game"
                  >
                    <i className="fas fa-chevron-right" />
                  </button>
                </div>
              </div>
            </div>

            <div className="showcase-dots" aria-label="Featured game slide indicators">
              {featuredGames.map((game, idx) => (
                <button
                  key={game.id}
                  type="button"
                  className={`showcase-dot ${idx === activeSlide ? 'active' : ''}`}
                  onClick={() => setActiveSlide(idx)}
                  aria-label={`Select ${game.title}`}
                />
              ))}
            </div>
          </div>

          {/* Right Panel Preview Deck */}
          <div className="storefront-thumbs">
            {featuredGames.map((game, idx) => (
              <div
                key={game.id}
                className={`thumb-card ${idx === activeSlide ? 'active' : ''}`}
                onClick={() => setActiveSlide(idx)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setActiveSlide(idx);
                  }
                }}
              >
                <div className="thumb-img">
                  <img src={game.image} alt={game.title} />
                </div>
                <div className="thumb-info">
                  <h4>{game.title}</h4>
                  <span className="thumb-badge">{game.badge}</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Main Content (Library List) */}
        <section className="main-content">
          <div className="vertical-library">
            <div className="library-header-row">
              <h3 className="library-title">LIBRARY ({allGames.length} GAMES)</h3>
              <Link href="/leaderboard" className="library-ranks-link">
                <i className="fas fa-trophy" /> GLOBAL RANKINGS
              </Link>
            </div>
            <div className="games-list-vertical">
              {allGames.map((game) => (
                <div key={game.id} className="list-item">
                  <div className="item-img-container">
                    <img src={game.image} alt={game.title} />
                  </div>
                  <div className="item-details">
                    <h4>{game.title}</h4>
                    <p className="readable-copy">{game.description}</p>
                    <span className="item-platforms">{game.platforms}</span>
                  </div>
                  <div className="item-actions">
                    <Link href={game.link} className="item-play-btn">
                      PLAY
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <Footer />
        </section>
      </motion.main>
    </>
  );
}
