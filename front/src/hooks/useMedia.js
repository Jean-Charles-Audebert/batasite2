import { useState, useEffect, useCallback, useMemo } from "react";
import { mediaService } from "../services/api";

// Clé du média système affiché quand un événement n'a pas d'image
export const EVENT_PLACEHOLDER_KEY = "event-placeholder";

export const useMedia = () => {
  const [medias, setMedias] = useState({});
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    try {
      const data = await mediaService.getMedia();
      // Map mediaId -> media pour accès rapide
      const mediaMap = {};
      data.forEach((media) => {
        mediaMap[media.id] = media;
      });
      setMedias(mediaMap);
    } catch (err) {
      console.error("Error loading media:", err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    reload();
  }, [reload]);

  const placeholder = useMemo(
    () => Object.values(medias).find((m) => m.system_key === EVENT_PLACEHOLDER_KEY) || null,
    [medias]
  );

  const getMediaUrl = (mediaId) => {
    if (!mediaId || !medias[mediaId]) {
      return null;
    }
    return medias[mediaId].url; // URL relative "/uploads/..." depuis le backend
  };

  return { medias, getMediaUrl, placeholder, loading, reload };
};
