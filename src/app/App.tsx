import React from 'react';
import { TopAppBar } from '../components/layout/TopAppBar';
import { LibraryNav } from '../components/layout/LibraryNav';
import { CentralWorkspace } from '../components/layout/CentralWorkspace';
import { EditingPanel } from '../components/layout/EditingPanel';
import { BottomStatusBar } from '../components/layout/BottomStatusBar';
import { MobileBottomNav } from '../components/layout/MobileBottomNav';
import { MobilePhotoEditor } from '../components/mobile/MobilePhotoEditor';
import { ImportModal } from '../components/common/ImportModal';
import { ExportModal } from '../components/common/ExportModal';
import { AIAssistantModal } from '../components/common/AIAssistantModal';
import { useApp } from '../hooks/useApp';
import { useIsMobile } from '../hooks/useIsMobile';
import { ShortcutsModal } from '../components/common/ShortcutsModal';

export const App: React.FC = () => {
  const {
    isExportModalOpen,
    setIsExportModalOpen,
    isAiAssistantOpen,
    setIsAiAssistantOpen,
    isShortcutsOpen,
    setIsShortcutsOpen,
    showSidePanels,
    mobileTab,
    activePhoto
  } = useApp();
  const isMobile = useIsMobile();

  const isMobileEditorFullScreen = isMobile && mobileTab === 'develop' && Boolean(activePhoto);

  return (
    <div className="app-container">
      {/* 1. Top Application Bar (hidden inside full-screen MobilePhotoEditor) */}
      {!isMobileEditorFullScreen && <TopAppBar />}

      {/* Keyboard Shortcuts Modal */}
      <ShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      {/* 2. Main Studio Workspace */}
      {isMobile ? (
        <div className="main-body" style={{ flexDirection: 'column' }}>
          {isMobileEditorFullScreen ? (
            <MobilePhotoEditor />
          ) : mobileTab === 'library' ? (
            <LibraryNav />
          ) : (
            <CentralWorkspace />
          )}
        </div>
      ) : (
        <div className="main-body">
          {showSidePanels && <LibraryNav />}
          <CentralWorkspace />
          {showSidePanels && <EditingPanel />}
        </div>
      )}

      {/* 3. Bottom Navigation (Mobile) or Telemetry Status Bar (Desktop) */}
      {!isMobileEditorFullScreen && (isMobile ? <MobileBottomNav /> : <BottomStatusBar />)}

      {/* 4. Non-Blocking Import Progress & Diagnostic Modal */}
      <ImportModal />

      {/* 5. Production Photo Export Modal */}
      <ExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
      />

      {/* 6. AI Studio Natural-Language Assistant */}
      <AIAssistantModal
        isOpen={isAiAssistantOpen}
        onClose={() => setIsAiAssistantOpen(false)}
      />
    </div>
  );
};
