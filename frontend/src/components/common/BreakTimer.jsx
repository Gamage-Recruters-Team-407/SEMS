// components/common/BreakTimer.jsx

import { useState, useEffect, useRef } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Coffee, Utensils, CupSoda, Bell } from 'lucide-react';
import API from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import audioService from './AudioService';
import { usePresence } from '../../context/PresenceContext';
import {
  BREAK_DURATIONS_MINUTES,
  BREAK_LABELS,
  BREAK_WINDOWS,
  computeAvailableBreaks,
  computeBreakEndTimestamp,
  computeRemainingSecondsFromEnd,
} from '../../config/breakConfig';
import { getCompanySeconds } from '../../utils/companyTime';

const breakIcons = { breakfast: Coffee, lunch: Utensils, tea: CupSoda };

const formatWindowTime = ({ hours, minutes }) =>
  `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours < 12 ? "AM" : "PM"}`;

const BreakTimer = () => {
  const { user } = useAuth();
  const outletContext = useOutletContext() || {};
  const { now: serverNow, serverTimeReady } = outletContext;
  const { trackBreakStart, trackBreakEnd } = usePresence();
  
  // ─── STATE ──────────────────────────────────────────────────────────────
  const [availableBreaks, setAvailableBreaks] = useState([]);
  const [takenBreaks, setTakenBreaks] = useState([]);
  const [attendanceActive, setAttendanceActive] = useState(false);
  const [currentBreak, setCurrentBreak] = useState(null);
  const [isOnBreak, setIsOnBreak] = useState(false);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [soundEnabled] = useState(true);
  const [showBreakAlert, setShowBreakAlert] = useState(false);
  const [breakAlertType, setBreakAlertType] = useState(null);
  const [isBreakEnding, setIsBreakEnding] = useState(false);
  
  // ─── REFS ──────────────────────────────────────────────────────────────
  const timerIntervalRef = useRef(null);
  const tickTockStartedRef = useRef(false);
  const breakEndNotifiedRef = useRef(false);
  const breakStartNotifiedRef = useRef(false);
  const isMountedRef = useRef(true);
  const isInitializedRef = useRef(false);
  const fetchBreakStatusRef = useRef(null);
  const hasAutoEndedRef = useRef(false);
  const soundEnabledRef = useRef(true);
  const userRef = useRef(null);
  const startTimerRef = useRef(null);
  const autoEndBreakRef = useRef(null);
  const breakEndAtMsRef = useRef(null);

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // ─── FETCH BREAK STATUS ──────────────────────────────────────────────
  const fetchBreakStatus = async () => {
    if (!isMountedRef.current) return;
    
    try {
      const response = await API.get('/attendance/break/status');
      const data = response.data?.data || response.data || {};
      setError(null);
      const nextAttendanceActive = Boolean(data.attendanceActive);
      setAttendanceActive(nextAttendanceActive);
      
      const nextTaken = Array.isArray(data.takenBreaks) ? data.takenBreaks : [];
      setTakenBreaks(nextTaken);
      setAvailableBreaks(
        Array.isArray(data.availableBreaks)
          ? data.availableBreaks
          : nextAttendanceActive
            ? computeAvailableBreaks(nextTaken, data.currentBreak?.type || null)
            : []
      );
      
      if (data.isOnBreak && data.currentBreak) {
        const duration = BREAK_DURATIONS_MINUTES[data.currentBreak.type];
        const remaining = data.currentBreak.remainingSeconds || 0;
        const total = duration * 60 || 900;
        
        console.log(`✅ On Break: ${data.currentBreak.label}, Remaining: ${remaining}s`);
        
        setCurrentBreak({
          type: data.currentBreak.type,
          label: data.currentBreak.label,
          remainingSeconds: remaining,
          totalSeconds: total,
          startTime: data.currentBreak.startTime || new Date()
        });
        setIsOnBreak(true);
        breakEndAtMsRef.current = Date.now() + remaining * 1000;
        setRemainingSeconds(remaining);
        setIsBreakEnding(remaining <= 10);
        breakStartNotifiedRef.current = true;
        breakEndNotifiedRef.current = false;
        hasAutoEndedRef.current = false;
        
        // Start timer immediately if on break
        if (remaining > 0 && !timerIntervalRef.current && startTimerRef.current) {
          startTimerRef.current();
        }
      } else {
        console.log('❌ Not on break');
        setIsOnBreak(false);
        breakEndAtMsRef.current = null;
        setCurrentBreak(null);
        setRemainingSeconds(0);
        setIsBreakEnding(false);
        breakStartNotifiedRef.current = false;
        breakEndNotifiedRef.current = true;
        hasAutoEndedRef.current = false;
        
        if (timerIntervalRef.current) {
          clearInterval(timerIntervalRef.current);
          timerIntervalRef.current = null;
        }
      }
    } catch (err) {
      console.error('Failed to fetch break status:', err);
      setError('Failed to load break status');
      setAttendanceActive(false);
      setAvailableBreaks([]);
    }
  };

  // Store ref to fetchBreakStatus for use in effects
  useEffect(() => {
    fetchBreakStatusRef.current = fetchBreakStatus;
  }, []);

  useEffect(() => {
    const refreshAttendanceStatus = () => fetchBreakStatusRef.current?.();
    window.addEventListener('sems:attendance-updated', refreshAttendanceStatus);
    return () =>
      window.removeEventListener('sems:attendance-updated', refreshAttendanceStatus);
  }, []);

  // ─── AUTO END BREAK ──────────────────────────────────────────────────
  const autoEndBreak = async () => {
    if (hasAutoEndedRef.current || !isMountedRef.current) return;
    
    hasAutoEndedRef.current = true;
    setIsBreakEnding(true);
    
    try {
      console.log('⏰ Auto ending break...');
      await API.post('/attendance/break/end');
      
      if (soundEnabledRef.current) {
        try {
          audioService.stopTickTock();
          audioService.playBreakEnd();
        } catch (e) {
          console.warn('Sound stop failed:', e);
        }
      }
      
      tickTockStartedRef.current = false;
      breakStartNotifiedRef.current = false;
      breakEndNotifiedRef.current = true;
      
      setBreakAlertType('end');
      setShowBreakAlert(true);
      setTimeout(() => setShowBreakAlert(false), 5000);
      
      setIsOnBreak(false);
      breakEndAtMsRef.current = null;
      setCurrentBreak(null);
      setRemainingSeconds(0);
      setIsBreakEnding(false);
      
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      
      // Notify Supabase Presence that the employee is back online
      trackBreakEnd();
      window.dispatchEvent(new Event('sems:attendance-updated'));
      
    } catch (err) {
      console.error('Failed to auto end break:', err);
      hasAutoEndedRef.current = false;
    }
  };

  // Store autoEndBreak in a ref so the timer interval always sees the latest
  // version without restarting the interval.
  useEffect(() => {
    autoEndBreakRef.current = autoEndBreak;
  });

  // ─── TIMER LOGIC ─────────────────────────────────────────────────────
  const startTimer = () => {
    if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
    }
    
    console.log('⏱️ Starting local timer interval');
    
    timerIntervalRef.current = setInterval(() => {
      if (!isMountedRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
        return;
      }
      
      setRemainingSeconds((prev) => {
        const newRemaining =
          breakEndAtMsRef.current !== null
            ? computeRemainingSecondsFromEnd(breakEndAtMsRef.current)
            : prev !== null && prev > 0
              ? prev - 1
              : 0;
        
        setIsBreakEnding(newRemaining <= 10 && newRemaining > 0);
        
        if (newRemaining <= 10 && newRemaining > 0 && soundEnabledRef.current && !breakEndNotifiedRef.current) {
          audioService.playSimpleBeep();
        }
        
        if (newRemaining <= 0) {
          if (timerIntervalRef.current) {
            clearInterval(timerIntervalRef.current);
            timerIntervalRef.current = null;
          }
          
          if (!hasAutoEndedRef.current && autoEndBreakRef.current) {
            console.log('⏰ Break reached 0, auto ending...');
            autoEndBreakRef.current();
          }
        }
        
        // No per-second network messages. The admin dashboard computes elapsed
        // time locally from the breakStartedAt timestamp in Presence.
        
        return newRemaining;
      });
    }, 1000);
  };

  // Store startTimer in ref
  useEffect(() => {
    startTimerRef.current = startTimer;
  }, []);

  // ─── START BREAK ──────────────────────────────────────────────────────
  const startBreak = async (breakType) => {
    if (!attendanceActive || loading) return;
    setLoading(true);
    setError(null);
    hasAutoEndedRef.current = false;
    
    try {
      console.log(`▶️ Starting ${breakType} break...`);
      const response = await API.post('/attendance/break/start', { breakType });
      const data = response.data?.data || response.data || {};
      const duration = BREAK_DURATIONS_MINUTES[breakType];
      
      if (soundEnabledRef.current) {
        try {
          audioService.playBreakStart();
          audioService.startTickTock();
          tickTockStartedRef.current = true;
        } catch (e) {
          console.warn('Sound play failed:', e);
        }
      }
      
      setBreakAlertType('start');
      setShowBreakAlert(true);
      setTimeout(() => setShowBreakAlert(false), 5000);
      
      const breakLabel = BREAK_LABELS[breakType] || breakType;
      const remaining = data.remainingSeconds || duration * 60 || 900;
      const total = duration * 60 || 900;
      
      console.log(`✅ Break started: ${breakLabel}, Remaining: ${remaining}s`);
      
      setIsOnBreak(true);
      setIsBreakEnding(false);
      breakEndAtMsRef.current = computeBreakEndTimestamp(remaining);
      setTakenBreaks((prev) => (prev.includes(breakType) ? prev : [...prev, breakType]));
      setAvailableBreaks((prev) => prev.filter((b) => b.type !== breakType));
      setCurrentBreak({
        type: breakType,
        label: breakLabel,
        remainingSeconds: remaining,
        totalSeconds: total,
        startTime: new Date()
      });
      setRemainingSeconds(remaining);
      breakStartNotifiedRef.current = true;
      breakEndNotifiedRef.current = false;
      
      if (startTimerRef.current) {
        startTimerRef.current();
      }
      
      // Notify Supabase Presence: employee is on break.
      // Prefer the backend start time so admin timers match the database.
      const breakStartedAt =
        data?.attendance?.breakStartTime ||
        data?.breakStartTime ||
        new Date().toISOString();
      trackBreakStart(breakType, breakStartedAt);
      window.dispatchEvent(new Event('sems:attendance-updated'));
      
    } catch (err) {
      console.error('Failed to start break:', err);
      setError(err.response?.data?.message || 'Failed to start break');
    } finally {
      setLoading(false);
    }
  };

  // ─── END BREAK (Manual) ──────────────────────────────────────────────
  const endBreak = async () => {
    setLoading(true);
    setError(null);
    hasAutoEndedRef.current = true;
    
    try {
      console.log('⏹️ Manually ending break...');
      await API.post('/attendance/break/end');
      
      if (soundEnabledRef.current) {
        try {
          audioService.stopTickTock();
          audioService.playBreakEnd();
        } catch (e) {
          console.warn('Sound stop failed:', e);
        }
      }
      
      tickTockStartedRef.current = false;
      breakStartNotifiedRef.current = false;
      breakEndNotifiedRef.current = true;
      
      setBreakAlertType('end');
      setShowBreakAlert(true);
      setTimeout(() => setShowBreakAlert(false), 5000);
      
      setIsOnBreak(false);
      breakEndAtMsRef.current = null;
      setCurrentBreak(null);
      setRemainingSeconds(0);
      setIsBreakEnding(false);
      
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      
      // Notify Supabase Presence: employee is back online
      trackBreakEnd();
      
    } catch (err) {
      console.error('Failed to end break:', err);
      setError(err.response?.data?.message || 'Failed to end break');
      hasAutoEndedRef.current = false;
    } finally {
      setLoading(false);
    }
  };



  // ─── EFFECT: INITIALIZE ──────────────────────────────────────────────────
  useEffect(() => {
    isMountedRef.current = true;
    isInitializedRef.current = true;

    const timerId = setTimeout(() => {
      if (isMountedRef.current && fetchBreakStatusRef.current) {
        fetchBreakStatusRef.current();
      }
    }, 0);

    return () => clearTimeout(timerId);
  }, []);

      // Re-read availability from the server as the company-local break windows change.
  useEffect(() => {
    const interval = setInterval(() => {
          if (isMountedRef.current && !isOnBreak) fetchBreakStatusRef.current?.();
    }, 30000);

    return () => {
      clearInterval(interval);
    };
  }, [isOnBreak]);

  // ─── EFFECT: START TIMER IF ON BREAK ────────────────────────────────
  useEffect(() => {
    if (isOnBreak && !timerIntervalRef.current && isInitializedRef.current) {
      console.log('🔄 Starting timer from effect');
      if (startTimerRef.current) {
        startTimerRef.current();
      }
    }
    
    if (!isOnBreak && timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
      timerIntervalRef.current = null;
    }
  }, [isOnBreak]);

  // ─── EFFECT: CLEANUP ──────────────────────────────────────────────────
  useEffect(() => {
    return () => {
      isMountedRef.current = false;
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
        timerIntervalRef.current = null;
      }
      if (tickTockStartedRef.current) {
        audioService.stopTickTock();
      }
    };
  }, []);

  // ─── FORMAT TIME ─────────────────────────────────────────────────────
  const formatTime = (seconds) => {
    if (seconds < 0) return '00:00';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  const companySeconds = serverTimeReady && serverNow ? getCompanySeconds(serverNow) : null;
  const minutes = companySeconds === null ? null : Math.floor(companySeconds / 60);

  return (
    <section className="eh-card eh-breaks">
      <h2><Coffee />Break availability</h2>
      {error && <p role="alert">{error}</p>}
      {showBreakAlert && (
        <p role="status">
          <Bell size={16} /> {currentBreak?.label || 'Break'} {breakAlertType === 'start' ? 'started' : 'ended'}
        </p>
      )}
      {!attendanceActive && !isOnBreak && (
        <p role="status">Mark attendance before starting a break.</p>
      )}
      {isOnBreak && currentBreak && (
        <div className="eh-active" data-ending={isBreakEnding}>
          <div className="eh-between">
            <strong>{currentBreak.label}</strong>
            <button onClick={endBreak} disabled={loading}>End Break</button>
          </div>
          <strong>{formatTime(remainingSeconds)}</strong>
          <span>{isBreakEnding ? 'Ending soon' : 'Time remaining'}</span>
          <progress aria-label="Break time remaining" value={remainingSeconds} max={currentBreak.totalSeconds} />
          <span>Started {new Date(currentBreak.startTime).toLocaleTimeString()} &middot; {BREAK_DURATIONS_MINUTES[currentBreak.type]} min</span>
        </div>
      )}
      <ul>
        {Object.entries(BREAK_WINDOWS).map(([type, { start, end }]) => {
          const Icon = breakIcons[type];
          const available = isOnBreak ? null : availableBreaks.find(item => item.type === type);
          const upcoming = minutes === null || minutes < start.hours * 60 + start.minutes;
          const state = isOnBreak && currentBreak?.type === type ? 'Active'
            : takenBreaks.includes(type) ? 'Taken'
            : minutes === null ? 'Checking time'
            : upcoming ? 'Upcoming'
            : minutes >= end.hours * 60 + end.minutes ? 'Closed' : 'Unavailable';

          return (
            <li key={type}>
              <Icon size={18} />
              <div>
                <strong>{BREAK_LABELS[type]}</strong>{' '}
                <small>{available?.remainingMinutes ?? BREAK_DURATIONS_MINUTES[type]} min</small>
                <span>{formatWindowTime(start)} &ndash; {formatWindowTime(end)}</span>
              </div>
              {available ? (
                <button onClick={() => startBreak(type)} disabled={loading || !attendanceActive || !serverTimeReady} aria-label={`Start ${BREAK_LABELS[type]}`}>
                  Start{available.remainingSeconds < 300 && ` (${formatTime(available.remainingSeconds)} left)`}
                </button>
              ) : (
                <span data-state={state}>{state}</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};

export default BreakTimer;
