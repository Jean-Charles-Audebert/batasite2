import { useState, useMemo } from "react";
import { useSite } from "../hooks/useSite";
import { useMedia } from "../hooks/useMedia";
import { siteService } from "../services/api";
import { DragDropList } from "../components/DragDropList";
import { MediaManager } from "../components/MediaManager";
import { MediaField } from "../components/MediaField";
import { AdminsPage } from "./AdminsPage";
import "./DashboardPage.css";
import { Icon } from "../components/Icon";

export const DashboardPage = ({ admin, onLogout }) => {
  const { site, setSite } = useSite();
  const { medias, placeholder, reload: reloadMedias } = useMedia();
  const [selectedSection, setSelectedSection] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState(null);
  const [view, setView] = useState('sections'); // 'sections', 'medias' ou 'admins'

  const handleSectionClick = (section) => {
    setSelectedSection(section);
  };

  const handleSave = async (sectionId, settings, visible) => {
    setLoading(true);
    setMessage(null);

    try {
      await siteService.updateSection(sectionId, settings, visible);
      
      // Update local state and selectedSection
      const updatedSite = {
        ...site,
        sections: site.sections.map((s) =>
          s.id === sectionId
            ? { ...s, settings, visible }
            : s
        ),
      };
      setSite(updatedSite);
      
      // Update selectedSection to the new reference
      const updatedSection = updatedSite.sections.find(s => s.id === sectionId);
      setSelectedSection(updatedSection);

      setMessage({ type: "success", text: "Section mise à jour avec succès!" });
    } catch (err) {
      setMessage({ type: "error", text: err.message });
    } finally {
      setLoading(false);
    }
  };

  if (!site) return <div className="dashboard-loading">Chargement...</div>;

  return (
    <div className="dashboard-page">
      <header className="dashboard-header">
        <div className="header-content">
          <h1>Batala Admin Dashboard</h1>
          <div className="user-info">
            <span>{admin.email} ({admin.role})</span>
            <button onClick={onLogout} className="logout-btn">
              Déconnexion
            </button>
          </div>
        </div>
      </header>

      <div className="dashboard-container">
        <aside className="sections-list">
          <h2>Sections</h2>
          {site.sections?.map((section) => (
            <button
              key={section.id}
              className={`section-btn ${selectedSection?.id === section.id && view === 'sections' ? "active" : ""}`}
              onClick={() => {
                handleSectionClick(section);
                setView('sections');
              }}
            >
              {section.id.charAt(0).toUpperCase() + section.id.slice(1)}
            </button>
          ))}
          
          <hr style={{ margin: '1rem 0', border: 'none', borderTop: '1px solid #ddd' }} />
          
          <button
            className={`section-btn ${view === 'medias' ? "active" : ""}`}
            onClick={() => setView('medias')}
          >
            🖼️ Médiathèque
          </button>

          <button
            className={`section-btn ${view === 'admins' ? "active" : ""}`}
            onClick={() => setView('admins')}
          >
            👥 Admins
          </button>
        </aside>

        <main className="section-editor">
          {view === 'admins' ? (
            <AdminsPage />
          ) : view === 'medias' ? (
            <MediaManager mode="manage" onLibraryChange={reloadMedias} />
          ) : selectedSection ? (
            <SectionEditor
              key={selectedSection.id}
              section={selectedSection}
              onSave={handleSave}
              loading={loading}
              message={message}
              medias={medias}
              placeholder={placeholder}
              onLibraryChange={reloadMedias}
            />
          ) : (
            <div className="no-selection">
              <p>Sélectionnez une section pour l'éditer</p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
};

// Usages des médias dans une section en cours d'édition (mêmes libellés que l'API)
const collectSectionUsages = (sectionId, settings) => {
  const usages = new Map();
  const add = (id, label) => {
    if (!id) return;
    if (!usages.has(id)) usages.set(id, []);
    usages.get(id).push(label);
  };
  add(settings.backgroundMediaId, `${sectionId} : image de fond`);
  add(settings.logoMediaId, `${sectionId} : logo`);
  (settings.events || []).forEach((e) => add(e.mediaId, `Événement « ${e.title || e.id} »`));
  (settings.images || []).forEach((img) => add(img.mediaId, `Galerie « ${img.alt || img.id} »`));
  return usages;
};

const SectionEditor = ({ section, onSave, loading, message: msgProp, medias, placeholder, onLibraryChange }) => {
  const [visible, setVisible] = useState(section.visible);
  
  // Initialize settings with default values based on section type
  const initializeSettings = (settings) => {
    const defaults = {
      text: settings?.text || [],
      events: settings?.events || [],
      images: settings?.images || [],
      videos: settings?.videos || [],
      backgroundMediaId: settings?.backgroundMediaId || null,
      logoMediaId: settings?.logoMediaId || null,
    };
    return { ...defaults, ...settings };
  };
  
  const [settings, setSettings] = useState(initializeSettings(section.settings));

  // L'éditeur est remonté à chaque changement de section (key={section.id})

  const handleTextChange = (index, value) => {
    const newText = [...(settings.text || [])];
    newText[index] = value;
    setSettings({ ...settings, text: newText });
  };

  const handleEventChange = (eventId, field, value) => {
    const newEvents = (settings.events || []).map((e) =>
      e.id === eventId ? { ...e, [field]: value } : e
    );
    setSettings({ ...settings, events: newEvents });
  };

  const handleImageChange = (imageId, field, value) => {
    const newImages = (settings.images || []).map((img) =>
      img.id === imageId ? { ...img, [field]: value } : img
    );
    setSettings({ ...settings, images: newImages });
  };

  const handleVideoChange = (videoId, value) => {
    const newVideos = (settings.videos || []).map((v) =>
      v.id === videoId ? { ...v, src: value } : v
    );
    setSettings({ ...settings, videos: newVideos });
  };

  const handleReorderEvents = (oldId, newId) => {
    const events = [...(settings.events || [])];
    const oldIndex = events.findIndex((e) => e.id === oldId);
    const newIndex = events.findIndex((e) => e.id === newId);
    
    if (oldIndex !== -1 && newIndex !== -1) {
      [events[oldIndex], events[newIndex]] = [events[newIndex], events[oldIndex]];
      const positionedEvents = events.map((e, i) => ({ ...e, position: i + 1 }));
      setSettings({ ...settings, events: positionedEvents });
    }
  };

  const handleReorderImages = (oldId, newId) => {
    const images = [...(settings.images || [])];
    const oldIndex = images.findIndex((img) => img.id === oldId);
    const newIndex = images.findIndex((img) => img.id === newId);
    
    if (oldIndex !== -1 && newIndex !== -1) {
      [images[oldIndex], images[newIndex]] = [images[newIndex], images[oldIndex]];
      const positionedImages = images.map((img, i) => ({ ...img, position: i + 1 }));
      setSettings({ ...settings, images: positionedImages });
    }
  };

  const setField = (field, mediaId) => {
    setSettings({ ...settings, [field]: mediaId });
  };

  // Usages non encore sauvegardés, pour prévenir la suppression d'une image choisie
  const pendingUsages = useMemo(() => collectSectionUsages(section.id, settings), [section.id, settings]);

  const mediaFieldProps = { medias, pendingUsages, onLibraryChange };

  const handleSectionSave = () => {
    onSave(section.id, settings, visible);
  };

  return (
    <div className="editor">
      <h2>{section.id.toUpperCase()}</h2>

      {msgProp && (
        <div className={`message ${msgProp.type}`}>{msgProp.text}</div>
      )}

      <div className="form-group">
        <label>
          <input
            type="checkbox"
            checked={visible}
            onChange={(e) => setVisible(e.target.checked)}
          />
          Visible
        </label>
      </div>

      {/* Hero section */}
      {section.type === "hero" && (
        <div className="hero-section-editor">
          <div className="form-group">
            <label>Image de fond</label>
            <MediaField
              {...mediaFieldProps}
              mediaId={settings.backgroundMediaId}
              onChange={(id) => setField("backgroundMediaId", id)}
            />
          </div>
          <div className="form-group">
            <label>Logo</label>
            <MediaField
              {...mediaFieldProps}
              mediaId={settings.logoMediaId}
              onChange={(id) => setField("logoMediaId", id)}
            />
          </div>
        </div>
      )}

      {/* Text sections (presentation, mundo) */}
      {(section.type === "presentation" || section.type === "mundo") && (
        <div className="text-section">
          {(settings.text || []).map((text, i) => (
            <div key={i} className="form-group">
              <label>Paragraphe {i + 1}</label>
              <textarea
                value={text}
                onChange={(e) => handleTextChange(i, e.target.value)}
                rows="4"
              />
            </div>
          ))}
        </div>
      )}

      {/* Events section with drag & drop */}
      {section.type === "events" && (
        <div className="events-section">
          <h3>Événements (glisser-déposer pour réordonner)</h3>
          <DragDropList
            items={(settings.events || []).map((e) => ({
              id: e.id,
              children: (
                <div className="event-editor">
                  <h4>{e.title}</h4>
                  <div className="form-group">
                    <label>Titre</label>
                    <input
                      type="text"
                      value={e.title}
                      onChange={(ev) =>
                        handleEventChange(e.id, "title", ev.target.value)
                      }
                      onMouseDown={(ev) => ev.stopPropagation()}
                    />
                  </div>
                  <div className="form-group">
                    <label>Description</label>
                    <textarea
                      value={e.description}
                      onChange={(ev) =>
                        handleEventChange(e.id, "description", ev.target.value)
                      }
                      rows="3"
                      onMouseDown={(ev) => ev.stopPropagation()}
                    />
                  </div>
                  <div className="form-group">
                    <label>Image</label>
                    <MediaField
                      {...mediaFieldProps}
                      mediaId={e.mediaId}
                      fallback={placeholder}
                      removeLabel="Remettre « À venir »"
                      onChange={(id) => handleEventChange(e.id, "mediaId", id)}
                    />
                  </div>
                  <div className="form-group">
                    <label>
                      <input
                        type="checkbox"
                        checked={e.visible}
                        onChange={(ev) =>
                          handleEventChange(e.id, "visible", ev.target.checked)
                        }
                        onMouseDown={(ev) => ev.stopPropagation()}
                      />
                      Visible
                    </label>
                  </div>
                </div>
              ),
            }))}
            onReorder={handleReorderEvents}
          />
        </div>
      )}

      {/* Gallery section with drag & drop */}
      {section.type === "gallery" && (
        <div className="gallery-section-editor">
          <h3>Images (glisser-déposer pour réordonner)</h3>
          <DragDropList
            items={(settings.images || []).map((img) => ({
              id: img.id,
              children: (
                <div className="image-editor">
                  <h4>{img.alt}</h4>
                  <div className="form-group">
                    <label>Alt text</label>
                    <input
                      type="text"
                      value={img.alt}
                      onChange={(e) =>
                        handleImageChange(img.id, "alt", e.target.value)
                      }
                      onMouseDown={(ev) => ev.stopPropagation()}
                    />
                  </div>
                  <div className="form-group">
                    <label>Image</label>
                    <MediaField
                      {...mediaFieldProps}
                      mediaId={img.mediaId}
                      emptyLabel="Aucune image (non affichée sur le site)"
                      onChange={(id) => handleImageChange(img.id, "mediaId", id)}
                    />
                  </div>
                  <div className="form-group">
                    <label>
                      <input
                        type="checkbox"
                        checked={img.visible}
                        onChange={(e) =>
                          handleImageChange(img.id, "visible", e.target.checked)
                        }
                        onMouseDown={(ev) => ev.stopPropagation()}
                      />
                      Visible
                    </label>
                  </div>
                </div>
              ),
            }))}
            onReorder={handleReorderImages}
          />

          <h3 style={{ marginTop: "2rem" }}>Vidéos YouTube</h3>
          {(settings.videos || []).map((video) => (
            <div key={video.id} className="form-group">
              <label>{video.title} <span title="Non supprimable"><Icon name="ban" style={{ marginLeft: "0.5rem", color: "#999" }} /></span></label>
              <input
                type="text"
                value={video.src}
                onChange={(e) =>
                  handleVideoChange(video.id, e.target.value)
                }
              />
            </div>
          ))}
        </div>
      )}

      <button
        className="save-btn"
        onClick={handleSectionSave}
        disabled={loading}
      >
        {loading ? "Sauvegarde..." : "Sauvegarder"}
      </button>
    </div>
  );
};
