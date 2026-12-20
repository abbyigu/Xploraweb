import { Navigate, Route, Routes } from 'react-router';
import { GiftRevealScreen } from './GiftRevealScreen';
import { GiftHomeScreen, GiftJoinScreen } from './GiftAccessScreens';
import { GiftCollectionScreen, GiftMemberAdventureScreen } from './GiftCollectionScreens';
import { GiftJournalScreen } from './GiftJournalScreen';
import { GiftBookScreen } from './GiftBookScreen';

/** Christmas 2026 gift routes. Rendered outside the public site shell
 * (no header / bottom nav) and never indexed — see App.tsx and robots.txt. */
export default function GiftRoutes() {
  return (
    <Routes>
      <Route path="/g/:token" element={<GiftRevealScreen />} />
      <Route path="/gift" element={<GiftHomeScreen />} />
      <Route path="/gift/join/:invite" element={<GiftJoinScreen />} />
      <Route path="/gift/:collectionId" element={<GiftCollectionScreen />} />
      <Route path="/gift/:collectionId/a/:adventureId" element={<GiftMemberAdventureScreen />} />
      <Route path="/gift/:collectionId/journal/:adventureId" element={<GiftJournalScreen />} />
      <Route path="/gift/:collectionId/book" element={<GiftBookScreen />} />
      <Route path="*" element={<Navigate to="/gift" replace />} />
    </Routes>
  );
}
