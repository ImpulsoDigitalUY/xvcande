(() => {
  // Configuración de Google Drive API
  // Obtén tu API key en: https://console.cloud.google.com/apis/credentials
  const GOOGLE_DRIVE_API_KEY = 'AIzaSyBMQZqufUUiP3lgN1mp8zRLv-cuLF7_Tb0';
  
  const albums = {
    exteriores: {
      name: 'Exteriores',
      folderId: '1g_VJY6eqX2Sttu3UG61hn3ZxpnX0xGVX'
    },
    evento: {
      name: 'Evento',
      folderId: '1M4HnPR7Je62yHvjZg758EYjmlfso7rKA'
    }
  };

  const params = new URLSearchParams(window.location.search);
  const requestedAlbum = params.get('album');
  const albumKey = requestedAlbum && albums[requestedAlbum] ? requestedAlbum : 'exteriores';
  const album = albums[albumKey];

  const galleryEl = document.getElementById('gallery');
  const progressText = document.getElementById('progressText');
  const emptyMessage = document.getElementById('emptyMessage');
  const pageTitle = document.getElementById('pageTitle');
  const pageSubtitle = document.getElementById('pageSubtitle');
  const albumLabel = document.getElementById('albumLabel');

  const viewerImage = document.getElementById('viewerImage');
  const viewerProgress = document.getElementById('viewerProgress');
  const downloadBtn = document.getElementById('downloadBtn');
  const lightboxEl = document.getElementById('lightbox');
  const lightbox = new bootstrap.Modal(lightboxEl);

  let images = [];
  let loadedCount = 0;
  let currentIndex = 0;

  albumLabel.textContent = `Álbum · ${album.name}`;
  pageTitle.textContent = `${album.name}`;
  pageSubtitle.textContent = 'Toca una imagen para verla en alta calidad y descargarla.';

  const thumbPlaceholder = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==';

  const observer = new IntersectionObserver(
    entries => {
      entries.forEach(entry => {
        if (!entry.isIntersecting) return;
        const img = entry.target;
        if (img.dataset.src && !img.dataset.loaded) {
          img.dataset.state = 'loading-full';
          img.src = img.dataset.src;
          img.dataset.loaded = '1';
        }
        observer.unobserve(img);
      });
    },
    { rootMargin: '200px 0px' }
  );

  const fetchManifest = async () => {
    try {
      await fetchFromGoogleDrive();
    } catch (error) {
      console.error('No se pudo cargar la lista de imágenes', error);
      emptyMessage.hidden = false;
      emptyMessage.textContent = 'No pudimos cargar las fotos. Intenta recargar la página.';
    }
  };

  const fetchFromGoogleDrive = async () => {
    if (!GOOGLE_DRIVE_API_KEY || GOOGLE_DRIVE_API_KEY === 'TU_API_KEY_AQUI') {
      emptyMessage.hidden = false;
      emptyMessage.textContent = 'Por favor configura tu API key de Google Drive en gallery.js';
      progressText.textContent = '0 / 0';
      return;
    }

    let allFiles = [];
    let pageToken = null;

    // Obtener todos los archivos usando paginación
    do {
      const apiUrl = `https://www.googleapis.com/drive/v3/files?` +
        `q='${album.folderId}'+in+parents+and+mimeType+contains+'image/'` +
        `&fields=files(id,name,mimeType,thumbnailLink,webContentLink),nextPageToken` +
        `&orderBy=name` +
        `&pageSize=1000` + // Máximo permitido
        (pageToken ? `&pageToken=${pageToken}` : '') +
        `&key=${GOOGLE_DRIVE_API_KEY}`;

      const response = await fetch(apiUrl);
      if (!response.ok) {
        throw new Error(`Error de Google Drive API: ${response.status}`);
      }

      const data = await response.json();
      allFiles = allFiles.concat(data.files || []);
      pageToken = data.nextPageToken;
      
      // Mostrar progreso mientras carga
      progressText.textContent = `Cargando... ${allFiles.length} fotos encontradas`;
    } while (pageToken);

    images = allFiles
      .filter(file => /\.jpe?g$/i.test(file.name) || file.mimeType.includes('image'))
      .map(file => ({
        id: file.id,
        name: file.name,
        // Thumbnail pequeño para la galería (tamaño 400px)
        thumbnailLink: `https://drive.google.com/thumbnail?id=${file.id}&sz=w400`,
        // URL de alta calidad para el visor (tamaño 2000px)
        fullUrl: `https://drive.google.com/thumbnail?id=${file.id}&sz=w2000`,
        // URL alternativa para descarga
        downloadUrl: `https://drive.google.com/uc?export=download&id=${file.id}`
      }));

    if (!images.length) {
      emptyMessage.hidden = false;
      emptyMessage.textContent = 'No se encontraron imágenes en esta carpeta de Google Drive.';
      progressText.textContent = '0 / 0';
      return;
    }

    renderGrid(images);
  };

  const renderGrid = list => {
    const fragment = document.createDocumentFragment();
    list.forEach((item, index) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'card-glass p-0 border-0';
      card.setAttribute('aria-label', `${album.name} ${index + 1}`);

      const badge = document.createElement('span');
      badge.className = 'badge-chip';
      badge.textContent = index + 1;

      const img = document.createElement('img');
      img.alt = `${album.name} ${index + 1}`;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      img.fetchPriority = 'low';
      img.src = thumbPlaceholder;
      
      // Usar thumbnail de Google Drive si está disponible, sino la URL completa
      const srcUrl = item.thumbnailLink || item.fullUrl;
      img.dataset.src = srcUrl;
      img.dataset.state = 'thumb';
      img.addEventListener('load', () => {
        if (img.dataset.state !== 'loading-full') return;
        if (img.classList.contains('is-loaded')) return;
        img.classList.add('is-loaded');
        loadedCount += 1;
        progressText.textContent = `${loadedCount} / ${images.length}`;
      });
      observer.observe(img);

      card.addEventListener('click', () => openViewer(index));

      card.appendChild(img);
      card.appendChild(badge);
      fragment.appendChild(card);
    });

    galleryEl.innerHTML = '';
    galleryEl.appendChild(fragment);
    emptyMessage.hidden = true;
    progressText.textContent = `${loadedCount} / ${images.length}`;
  };

  const openViewer = index => {
    currentIndex = index;
    updateViewer();
    lightbox.show();
  };

  const updateViewer = () => {
    const item = images[currentIndex];
    if (!item) return;
    const fullUrl = item.fullUrl;
    viewerImage.classList.remove('is-loaded');
    viewerImage.src = fullUrl;
    viewerImage.onload = () => viewerImage.classList.add('is-loaded');
    downloadBtn.href = item.downloadUrl || fullUrl;
    downloadBtn.setAttribute('download', item.name);
    viewerProgress.textContent = `Foto ${currentIndex + 1} de ${images.length}`;
    prefetchNeighbors();
  };

  const prefetchNeighbors = () => {
    const neighbors = [currentIndex + 1, currentIndex - 1]
      .map(i => (i + images.length) % images.length)
      .filter(i => images[i]);
    neighbors.forEach(i => {
      const item = images[i];
      const preload = new Image();
      preload.src = item.fullUrl;
    });
  };

  document.getElementById('nextBtn').addEventListener('click', () => {
    currentIndex = (currentIndex + 1) % images.length;
    updateViewer();
  });

  document.getElementById('prevBtn').addEventListener('click', () => {
    currentIndex = (currentIndex - 1 + images.length) % images.length;
    updateViewer();
  });

  lightboxEl.addEventListener('show.bs.modal', () => {
    // Aplicar blur al contenido principal
    document.querySelector('main')?.classList.add('blur-background');
    document.querySelector('nav')?.classList.add('blur-background');
  });

  lightboxEl.addEventListener('shown.bs.modal', () => {
    document.addEventListener('keydown', handleKeys);
  });

  lightboxEl.addEventListener('hidden.bs.modal', () => {
    document.removeEventListener('keydown', handleKeys);
    // Remover blur del contenido principal
    document.querySelector('main')?.classList.remove('blur-background');
    document.querySelector('nav')?.classList.remove('blur-background');
  });

  const handleKeys = event => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      document.getElementById('nextBtn').click();
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      document.getElementById('prevBtn').click();
    }
    if (event.key === 'Escape') {
      lightbox.hide();
    }
  };

  fetchManifest();
})();
