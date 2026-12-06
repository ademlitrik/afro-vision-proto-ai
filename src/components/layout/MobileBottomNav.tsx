import React from 'react';
import { Grid, Sliders, FolderKanban, Sparkles, Download } from 'lucide-react';
import { useApp } from '../../hooks/useApp';

export const MobileBottomNav: React.FC = () => {
  const {
    mobileTab,
    setMobileTab,
    setCurrentView,
    setIsAiAssistantOpen,
    setIsExportModalOpen,
    activePhoto
  } = useApp();

  const items: Array<{
    id: 'grid' | 'develop' | 'library' | 'ai' | 'export';
    label: string;
    icon: React.ReactNode;
    disabled?: boolean;
  }> = [
    { id: 'grid', label: 'Photos', icon: <Grid size={18} /> },
    { id: 'develop', label: 'Edit', icon: <Sliders size={18} />, disabled: !activePhoto },
    { id: 'library', label: 'Folders', icon: <FolderKanban size={18} /> },
    { id: 'ai', label: 'AI Look', icon: <Sparkles size={18} /> },
    { id: 'export', label: 'Export', icon: <Download size={18} /> }
  ];

  const handlePress = (id: 'grid' | 'develop' | 'library' | 'ai' | 'export') => {
    if (id === 'grid') {
      setMobileTab('grid');
      setCurrentView('library');
    } else if (id === 'develop') {
      if (!activePhoto) return;
      setMobileTab('develop');
      setCurrentView('develop');
    } else if (id === 'library') {
      setMobileTab('library');
    } else if (id === 'ai') {
      setIsAiAssistantOpen(true);
    } else if (id === 'export') {
      setIsExportModalOpen(true);
    }
  };

  return (
    <nav style={styles.nav} aria-label="Mobile Navigation">
      {items.map(item => {
        const isActive = item.id === mobileTab;
        return (
          <button
            key={item.id}
            style={{
              ...styles.navItem,
              color: isActive ? 'var(--accent-gold)' : 'var(--text-secondary)',
              opacity: item.disabled ? 0.35 : 1
            }}
            disabled={item.disabled}
            onClick={() => handlePress(item.id)}
          >
            <div
              style={{
                ...styles.iconWrap,
                backgroundColor: isActive ? 'rgba(226, 164, 57, 0.14)' : 'transparent'
              }}
            >
              {item.icon}
            </div>
            <span style={styles.label}>{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};

const styles: Record<string, React.CSSProperties> = {
  nav: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: 'var(--bg-panel)',
    borderTop: '1px solid var(--border-default)',
    padding: '6px 4px calc(6px + env(safe-area-inset-bottom, 0px)) 4px',
    flexShrink: 0,
    zIndex: 120
  },
  navItem: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    flex: 1,
    padding: '4px 2px',
    fontSize: 10,
    fontWeight: 600,
    touchAction: 'manipulation'
  },
  iconWrap: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '4px 12px',
    borderRadius: 12,
    transition: 'background-color 150ms ease'
  },
  label: {
    fontSize: 10,
    letterSpacing: '0.02em'
  }
};
