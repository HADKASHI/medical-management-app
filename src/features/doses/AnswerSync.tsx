import { useEffect } from 'react';
import { useStockItems } from '@/features/stock/stockItems';
import { answerQueue, sendWaitingAnswers } from './answers';
import { useDoseScheduleVersions } from './doseSchedules';
import { useDoseList, useRecentAsNeededDoses } from './dueDoses';

const RETRY_MS = 60_000;

/**
 * Sends waiting Answers whenever that can work: when the app opens or is
 * returned to, when the connection comes back, and every minute. iOS runs
 * nothing while the app is closed. It also keeps what Dose logging needs
 * offline on the device, whichever screen is open.
 */
export function AnswerSync() {
  useDoseList();
  useStockItems();
  useDoseScheduleVersions();
  useRecentAsNeededDoses();

  useEffect(() => {
    void answerQueue.refresh();
    sendWaitingAnswers();
    const onVisible = () => {
      if (document.visibilityState === 'visible') sendWaitingAnswers();
    };
    const timer = setInterval(sendWaitingAnswers, RETRY_MS);
    window.addEventListener('online', sendWaitingAnswers);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', sendWaitingAnswers);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  return null;
}
