"use client";

import React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { motion } from "framer-motion";
import { collection, addDoc, getDocs, limit, orderBy, query, where } from "firebase/firestore";
import { db } from "../../lib/firebase";
import { gamesMap } from "../../lib/games";
import { useAuth } from "../../hooks/useAuth";
import { useRadio } from "../providers/RadioProvider";
import { useToast } from "../providers/ToastProvider";

interface LeaderboardEntry {
  key: string;
  uid: string | null;
  username: string;
  score: number;
}

interface GameCabinetClientProps {
  slug: string;
}

export default function GameCabinetClient({ slug }: GameCabinetClientProps): React.JSX.Element {
  const game = gamesMap[slug];
  const iframeRef = React.useRef<HTMLIFrameElement>(null);
  const { user: currentUser } = useAuth();
  const { isPlaying: isRadioPlaying, setDrawerOpen: setRadioDrawerOpen } = useRadio();
  const { showToast } = useToast();
  const [leaderboard, setLeaderboard] = React.useState<LeaderboardEntry[]>([]);
  const [userRankInfo, setUserRankInfo] = React.useState<{ rank: number; score: number } | null>(null);
  const [scoresLoading, setScoresLoading] = React.useState(true);
  const [scoreNotice, setScoreNotice] = React.useState<string | null>(null);
  const [showMobileScores, setShowMobileScores] = React.useState(false);
  const [isMuted, setIsMuted] = React.useState(false);
  const [crtEnabled, setCrtEnabled] = React.useState(true);
  const [cinemaMode, setCinemaMode] = React.useState(false);

  React.useEffect(() => {
    if (typeof window !== "undefined") {
      if (localStorage.getItem("finixx_muted") === "true") {
        setIsMuted(true);
      }
      if (localStorage.getItem("finixx_crt") === "false") {
        setCrtEnabled(false);
      }
      setCinemaMode(document.body.classList.contains("sidebar-collapsed"));
    }
  }, []);

  React.useEffect(() => {
    if (iframeRef.current?.contentWindow && typeof window !== "undefined") {
      iframeRef.current.contentWindow.postMessage(
        { type: "FINIXX_MUTE", muted: isMuted },
        window.location.origin
      );
    }
  }, [isMuted]);

  React.useEffect(() => {
    const topHeader = document.querySelector(".mobile-top-header") as HTMLElement | null;
    if (topHeader) topHeader.style.display = "none";
    return () => {
      if (topHeader) topHeader.style.display = "";
    };
  }, []);

  const firebaseClientConfig = React.useMemo(
    () => ({
      apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY || "",
      authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN || "",
      projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "",
      storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET || "",
      messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || "",
      appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID || "",
    }),
    []
  );

  const sendConfigToIframe = React.useCallback(() => {
    if (!iframeRef.current?.contentWindow || typeof window === "undefined") return;
    const origin = window.location.origin;
    iframeRef.current.contentWindow.postMessage({ type: "FINIXX_MUTE", muted: isMuted }, origin);
    if (firebaseClientConfig.apiKey && firebaseClientConfig.apiKey !== "your_api_key_here") {
      iframeRef.current.contentWindow.postMessage(
        { type: "FINIXX_FIREBASE_CONFIG", config: firebaseClientConfig },
        origin
      );
    }
  }, [firebaseClientConfig, isMuted]);

  const iframeSrc = game ? game.src : "";

  if (!game) notFound();

  const fetchScores = React.useCallback(async () => {
    if (
      !process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
      process.env.NEXT_PUBLIC_FIREBASE_API_KEY === "your_api_key_here"
    ) {
      setScoresLoading(false);
      return;
    }
    try {
      setScoresLoading(true);
      let querySnapshot;
      try {
        const indexedQuery = query(
          collection(db, "scores"),
          where("game", "==", slug),
          orderBy("score", "desc"),
          limit(50)
        );
        querySnapshot = await getDocs(indexedQuery);
      } catch (indexErr: unknown) {
        const code =
          typeof indexErr === "object" && indexErr !== null && "code" in indexErr
            ? String((indexErr as { code?: string }).code)
            : "";
        if (code !== "failed-precondition") throw indexErr;
        querySnapshot = await getDocs(query(collection(db, "scores"), where("game", "==", slug)));
      }

      const bestByPlayer = new Map<string, LeaderboardEntry>();
      querySnapshot.forEach((docSnap) => {
        const data = docSnap.data();
        const numericScore = Number(data.score);
        if (!Number.isFinite(numericScore) || numericScore <= 0) return;

        const cleanName =
          typeof data.username === "string" && data.username.trim()
            ? data.username.trim().slice(0, 64)
            : "Player";
        const uid = typeof data.uid === "string" && data.uid ? data.uid : null;
        const playerKey = uid ? `uid:${uid}` : `name:${cleanName.toLowerCase()}`;
        const existing = bestByPlayer.get(playerKey);

        if (!existing || numericScore > existing.score) {
          bestByPlayer.set(playerKey, {
            key: playerKey,
            uid,
            username: cleanName,
            score: numericScore,
          });
        }
      });

      const sorted = Array.from(bestByPlayer.values()).sort((a, b) => b.score - a.score);
      setLeaderboard(sorted.slice(0, 5));

      if (currentUser?.uid) {
        const myIdx = sorted.findIndex((entry) => entry.uid === currentUser.uid);
        setUserRankInfo(myIdx >= 0 ? { rank: myIdx + 1, score: sorted[myIdx].score } : null);
      } else {
        setUserRankInfo(null);
      }
    } catch (err) {
      console.error("Error fetching leaderboard:", err);
    } finally {
      setScoresLoading(false);
    }
  }, [slug, currentUser?.uid]);

  React.useEffect(() => {
    fetchScores();
  }, [fetchScores]);

  React.useEffect(() => {
    const handleMessage = async (event: MessageEvent) => {
      if (typeof window === "undefined") return;
      if (event.origin !== window.location.origin) return;
      if (iframeRef.current?.contentWindow && event.source !== iframeRef.current.contentWindow) return;
      if (!event.data || typeof event.data !== "object") return;

      if (event.data.type === "FINIXX_REQUEST_FIREBASE_CONFIG") {
        sendConfigToIframe();
        return;
      }

      if (event.data.type === "FINIXX_GAME_OVER") {
        const gameSlug = typeof event.data.game === "string" ? event.data.game : "";
        if (!gamesMap[gameSlug]) return;

        const numericScore = Math.floor(Number(event.data.score));
        if (!Number.isFinite(numericScore) || numericScore <= 0 || numericScore > 10000000) return;

        if (!currentUser) {
          setScoreNotice(`Sign in to save your ${numericScore} pt run to the global leaderboard.`);
          return;
        }

        const username =
          currentUser.displayName || currentUser.email?.split("@")[0] || "Gamer";

        if (
          !process.env.NEXT_PUBLIC_FIREBASE_API_KEY ||
          process.env.NEXT_PUBLIC_FIREBASE_API_KEY === "your_api_key_here"
        )
          return;
        try {
          await addDoc(collection(db, "scores"), {
            uid: currentUser.uid,
            username: username.slice(0, 64),
            game: gameSlug,
            score: numericScore,
            timestamp: new Date(),
          });
          setScoreNotice(`Score ${numericScore} uploaded to leaderboard!`);
          setTimeout(fetchScores, 800);
        } catch (err) {
          console.error("Error writing score:", err);
        }
      }
    };

    window.addEventListener("message", handleMessage);
    sendConfigToIframe();
    return () => window.removeEventListener("message", handleMessage);
  }, [currentUser, fetchScores, sendConfigToIframe]);

  const handleRestart = () => {
    if (iframeRef.current) {
      iframeRef.current.src = iframeSrc;
    }
  };

  const handleToggleMute = () => {
    const newMuted = !isMuted;
    setIsMuted(newMuted);
    localStorage.setItem("finixx_muted", String(newMuted));
    if (iframeRef.current?.contentWindow) {
      iframeRef.current.contentWindow.postMessage(
        { type: "FINIXX_MUTE", muted: newMuted },
        window.location.origin
      );
      try {
        const iframeDoc = iframeRef.current.contentDocument;
        if (iframeDoc) {
          iframeDoc.querySelectorAll("audio, video").forEach((el) => {
            (el as HTMLMediaElement).muted = newMuted;
          });
        }
      } catch {
        // cross-origin or restricted, ignore
      }
    }
  };

  const handleToggleCrt = () => {
    const next = !crtEnabled;
    setCrtEnabled(next);
    try {
      localStorage.setItem("finixx_crt", String(next));
    } catch {
      // ignore storage failure
    }
  };

  const handleToggleCinema = () => {
    const next = !document.body.classList.contains("sidebar-collapsed");
    document.body.classList.toggle("sidebar-collapsed", next);
    setCinemaMode(next);
    try {
      localStorage.setItem("finixx_sidebar_collapsed", String(next));
    } catch {
      // ignore storage failure
    }
  };

  const handleFullscreen = () => {
    const container = document.getElementById("cabinet-container");
    if (!container || typeof container.requestFullscreen !== "function") {
      showToast("Fullscreen is unavailable in this browser. Rotate device for wide play.", "info");
      return;
    }
    if (!document.fullscreenElement) {
      container
        .requestFullscreen()
        .then(() => {
          if (window.screen?.orientation?.lock) {
            window.screen.orientation.lock("landscape" as OrientationLockType).catch(() => {});
          }
        })
        .catch(() => {
          showToast("Could not enter fullscreen mode.", "info");
        });
    } else {
      document
        .exitFullscreen()
        .then(() => {
          if (window.screen?.orientation?.unlock) {
            window.screen.orientation.unlock();
          }
        })
        .catch(() => {});
    }
  };

  const leaderboardContent = (
    <>
      {scoresLoading ? (
        <div
          style={{
            color: "#9692a8",
            fontSize: "16px",
            textAlign: "center",
            marginTop: "24px",
            fontFamily: "'Jersey 10', sans-serif",
            letterSpacing: "1px",
          }}
        >
          LOADING SCORES...
        </div>
      ) : leaderboard.length === 0 ? (
        <div
          style={{
            color: "#55506a",
            fontSize: "16px",
            textAlign: "center",
            marginTop: "30px",
            fontFamily: "'Jersey 10', sans-serif",
            letterSpacing: "1px",
          }}
        >
          NO RECORD YET
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "10px", marginTop: "10px" }}>
          {leaderboard.map((item, idx) => {
            const isSelf = Boolean(currentUser?.uid && item.uid === currentUser.uid);
            return (
              <div
                key={item.key}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  background: isSelf ? "#1d1436" : "#15002b",
                  border: isSelf ? "2px solid #dfc06f" : "2px solid #282335",
                  padding: "8px 15px",
                  fontFamily: "'Jersey 10', sans-serif",
                  fontSize: "22px",
                  color: "#fff",
                  boxSizing: "border-box",
                  letterSpacing: "1px",
                }}
              >
                <span>
                  {idx + 1}. {item.username}
                  {isSelf && (
                    <span style={{ color: "#00ffcc", fontSize: "16px", marginLeft: "8px" }}>
                      (YOU)
                    </span>
                  )}
                </span>
                <span style={{ color: "#dfc06f" }}>{item.score}</span>
              </div>
            );
          })}
        </div>
      )}

      {userRankInfo && userRankInfo.rank > 5 && (
        <div
          style={{
            marginTop: "12px",
            padding: "8px 14px",
            background: "#0e0c15",
            border: "1px solid #dfc06f",
            display: "flex",
            justifyContent: "space-between",
            fontFamily: "'Jersey 10', sans-serif",
            fontSize: "18px",
            color: "#dfc06f",
            letterSpacing: "1px",
          }}
        >
          <span>YOUR BEST RANK: #{userRankInfo.rank}</span>
          <span>{userRankInfo.score} PTS</span>
        </div>
      )}

      {(scoreNotice || !currentUser) && (
        <div
          style={{
            marginTop: "14px",
            padding: "10px 14px",
            background: "#0e0c15",
            border: "1px solid #282335",
            display: "flex",
            flexWrap: "wrap",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "10px",
            fontFamily: "'Jersey 10', sans-serif",
            fontSize: "16px",
            color: "#9692a8",
            letterSpacing: "0.8px",
          }}
        >
          <span>{scoreNotice || "Playing as Guest — sign in to save your runs globally."}</span>
          {!currentUser && (
            <Link
              href="/login"
              style={{
                background: "#dfc06f",
                color: "#0e0c15",
                padding: "4px 12px",
                textDecoration: "none",
                fontWeight: "bold",
                letterSpacing: "1px",
              }}
            >
              SIGN IN
            </Link>
          )}
        </div>
      )}
    </>
  );

  return (
    <motion.main
      className="page"
      initial={{ opacity: 0, scale: 0.98 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.25, ease: "easeInOut" }}
      style={{
        width: "100%",
        minHeight: "100vh",
        display: "flex",
        flexDirection: "column",
        background: "#0e0c15",
        position: "relative",
        overflow: "visible",
      }}
    >
      <div
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          width: "100%",
          height: "100%",
          backgroundImage: `url(${game.bg})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          filter: "blur(30px) opacity(0.12)",
          zIndex: 1,
          pointerEvents: "none",
        }}
      />

      <div id="cabinet-container" className="cabinet-container">
        <div className="game-title-header">
          <div style={{ display: "flex", alignItems: "center", gap: "15px" }}>
            <Link
              href="/"
              style={{
                color: "#dfc06f",
                display: "flex",
                alignItems: "center",
                gap: "8px",
                textDecoration: "none",
              }}
            >
              <i className="fas fa-arrow-left" />
              <span className="cabinet-header-title" style={{ fontSize: "20px", fontWeight: "bold" }}>
                STORE
              </span>
            </Link>
            <span style={{ color: "#55506a", fontSize: "20px" }}>/</span>
            <span
              className="cabinet-header-title"
              style={{
                color: "#fff",
                fontSize: "22px",
                fontWeight: "bold",
                letterSpacing: "1px",
              }}
            >
              {game.title}
            </span>
          </div>

          <div className="desktop-header-controls">
            <button onClick={handleRestart} className="cabinet-hdr-btn primary">
              <i className="fas fa-redo" /> RESTART
            </button>
            <button
              onClick={handleToggleMute}
              title="Toggle in-game SFX mute"
              className={`cabinet-hdr-btn ${isMuted ? "danger" : ""}`}
            >
              <i className={isMuted ? "fas fa-volume-mute" : "fas fa-volume-up"} />{" "}
              {isMuted ? "SFX MUTED" : "SFX ON"}
            </button>
            <button
              onClick={() => setRadioDrawerOpen(true)}
              title="Open Arcade Radio BGM"
              className={`cabinet-hdr-btn ${isRadioPlaying ? "cyan" : ""}`}
            >
              <i className="fas fa-music" /> {isRadioPlaying ? "BGM ON" : "RADIO"}
            </button>
            <button
              onClick={handleToggleCrt}
              title="Toggle CRT Scanline Filter"
              className={`cabinet-hdr-btn ${crtEnabled ? "" : "muted"}`}
            >
              {crtEnabled ? "CRT: ON" : "CRT: OFF"}
            </button>
            <button
              onClick={handleToggleCinema}
              title="Toggle Wide Cinema Mode"
              className={`cabinet-hdr-btn ${cinemaMode ? "primary" : ""}`}
            >
              <i className="fas fa-left-right" /> {cinemaMode ? "SIDEBAR" : "WIDE"}
            </button>
            <button onClick={handleFullscreen} className="cabinet-hdr-btn">
              <i className="fas fa-expand" /> FULLSCREEN
            </button>
          </div>
        </div>

        <div className="game-body-layout">
          <div className={`arcade-cabinet-screen ${game.isSquare ? "is-square" : ""}`}>
            {crtEnabled && slug !== "scribble" && (
              <div
                style={{
                  position: "absolute",
                  inset: 0,
                  background:
                    "linear-gradient(rgba(18, 16, 16, 0) 50%, rgba(0, 0, 0, 0.18) 50%), linear-gradient(90deg, rgba(255, 0, 0, 0.03), rgba(0, 255, 0, 0.015), rgba(0, 0, 255, 0.03))",
                  backgroundSize: "100% 4px, 6px 100%",
                  zIndex: 5,
                  pointerEvents: "none",
                }}
              />
            )}
            <iframe
              ref={iframeRef}
              src={iframeSrc}
              onLoad={sendConfigToIframe}
              style={{
                width: "100%",
                height: "100%",
                border: "none",
                overflow: "hidden",
              }}
              title={game.title}
              scrolling="no"
              allow="fullscreen"
            />
          </div>

          <div className="leaderboard-panel">
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderBottom: "2px solid #282335",
                paddingBottom: "10px",
                marginBottom: "8px",
              }}
            >
              <h2
                style={{
                  fontFamily: "'Jersey 10', sans-serif",
                  fontSize: "26px",
                  color: "#dfc06f",
                  margin: 0,
                  letterSpacing: "1.5px",
                }}
              >
                <i className="fas fa-trophy" style={{ marginRight: "8px" }} /> LEADERBOARD
              </h2>
              <Link
                href="/leaderboard"
                style={{
                  color: "#9692a8",
                  border: "1px solid #282335",
                  padding: "3px 10px",
                  fontSize: "14px",
                  letterSpacing: "1px",
                  fontFamily: "'Jersey 10', sans-serif",
                }}
              >
                ALL RANKINGS
              </Link>
            </div>
            {leaderboardContent}
          </div>

          <div className="mobile-action-bar">
            <button onClick={handleRestart} className="mobile-act-btn gold">
              <i className="fas fa-redo" /> RESTART
            </button>
            <button onClick={() => setShowMobileScores(true)} className="mobile-act-btn">
              <i className="fas fa-trophy" /> SCORES
            </button>
            <button
              onClick={() => setRadioDrawerOpen(true)}
              className={`mobile-act-btn ${isRadioPlaying ? "cyan" : ""}`}
            >
              <i className="fas fa-music" /> BGM
            </button>
            <button
              onClick={handleToggleMute}
              className={`mobile-act-btn ${isMuted ? "danger" : ""}`}
            >
              <i className={isMuted ? "fas fa-volume-mute" : "fas fa-volume-up"} />{" "}
              {isMuted ? "MUTED" : "SFX"}
            </button>
            <button onClick={handleFullscreen} className="mobile-act-btn last">
              <i className="fas fa-expand" /> FULL
            </button>
          </div>
        </div>
      </div>

      {showMobileScores && (
        <div className="mobile-scores-overlay">
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginBottom: "16px",
              borderBottom: "2px solid #282335",
              paddingBottom: "12px",
              flexShrink: 0,
            }}
          >
            <h2
              style={{
                fontFamily: "'Jersey 10', sans-serif",
                fontSize: "26px",
                color: "#dfc06f",
                letterSpacing: "1.5px",
                margin: 0,
              }}
            >
              <i className="fas fa-trophy" style={{ marginRight: "8px" }} /> LEADERBOARD
            </h2>
            <button
              onClick={() => setShowMobileScores(false)}
              style={{
                background: "none",
                border: "2px solid #282335",
                color: "#9692a8",
                fontSize: "18px",
                cursor: "pointer",
                padding: "4px 12px",
                fontFamily: "'Jersey 10', sans-serif",
                letterSpacing: "1px",
              }}
            >
              <i className="fas fa-times" /> CLOSE
            </button>
          </div>
          {leaderboardContent}
        </div>
      )}
    </motion.main>
  );
}
