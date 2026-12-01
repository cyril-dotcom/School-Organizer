/**
 * School Organizer Web Application Engine
 * Hierarchical Groups, Multi-Tab Workspace & Line-Wrapping Fixes
 */

const DB_NAME = 'SchoolHubDB';
const DB_VERSION = 1;
const STORE_NAME = 'stateStore';
const STATE_KEY = 'currentAppState';

// Initial state model
let appData = {
  userName: '',
  groups: [],
  files: [],
  activeItemId: null,
  activeItemType: null
};

// Open Tabs State
let openTabs = [];
let activeTabId = null;

let db = null;

// Initialize IndexedDB Database
function initDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (e) => {
      db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    request.onsuccess = (e) => {
      db = e.target.result;
      resolve(db);
    };

    request.onerror = (e) => {
      console.error('IndexedDB error:', e);
      reject(e);
    };
  });
}

// Load state from IndexedDB
async function loadData() {
  try {
    await initDB();
    const data = await getFromDB(STATE_KEY);
    if (data && (data.groups || data.files || data.userName)) {
      appData = data;
      if (!appData.groups) appData.groups = [];
      if (!appData.files) appData.files = [];
      updateStorageStatus('IndexedDB Active');
    } else {
      appData = getDefaultData();
    }

    removeSampleFiles();
    checkAuthStatus();

  } catch (e) {
    console.warn('IndexedDB unavailable, falling back to LocalStorage:', e);
    loadLocalStorageFallback();
    removeSampleFiles();
    checkAuthStatus();
  }
}

function checkAuthStatus() {
  const authScreen = document.getElementById('auth-screen');
  if (!authScreen) return;
  if (appData.userName && appData.userName.trim() !== '') {
    authScreen.classList.remove('active');
  } else {
    authScreen.classList.add('active');
  }
}

function handleSignIn() {
  const nameInput = document.getElementById('user-name-input');
  if (!nameInput) return;
  const name = nameInput.value.trim();
  if (name) {
    appData.userName = name;
    saveData();
    const authScreen = document.getElementById('auth-screen');
    if (authScreen) authScreen.classList.remove('active');
  }
}

// Remove sample demo files if any
function removeSampleFiles() {
  const sampleNames = [
    'Cell_Mitosis_Lab_Notes.txt',
    'Quadratic_Formulas_Summary.txt',
    'WW2_Key_Events_Timeline.txt'
  ];

  const initialCount = appData.files.length;
  appData.files = appData.files.filter(f => !sampleNames.includes(f.name));

  const sampleGroupNames = ['Science', 'Biology', 'Mathematics', 'History'];
  appData.groups = appData.groups.filter(g => {
    if (sampleGroupNames.includes(g.name)) {
      const hasUserFiles = appData.files.some(f => f.parentId === g.id);
      const hasSubGroups = appData.groups.some(sub => sub.parentId === g.id);
      return hasUserFiles || hasSubGroups;
    }
    return true;
  });

  if (appData.files.length !== initialCount) {
    saveData();
  }
}

function getFromDB(key) {
  return new Promise((resolve) => {
    if (!db) return resolve(null);
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const request = store.get(key);

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

// Save state to IndexedDB & LocalStorage Backup Sync
async function saveData() {
  try {
    localStorage.setItem('school_organizer_data_v1', JSON.stringify(appData));
    localStorage.setItem('school_organizer_data', JSON.stringify(appData));
  } catch (e) {
    console.warn('LocalStorage backup quota reached, continuing with IndexedDB:', e);
  }

  if (db) {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(appData, STATE_KEY);
      tx.oncomplete = () => {
        updateStorageStatus('IndexedDB Active');
      };
      tx.onerror = () => {
        updateStorageStatus('Saved (LocalStorage Fallback)');
      };
      return;
    } catch (e) {
      console.error('Error saving to IndexedDB:', e);
    }
  }
}

function loadLocalStorageFallback() {
  try {
    const json = localStorage.getItem('school_organizer_data_v1') || localStorage.getItem('school_organizer_data');
    if (json) {
      appData = JSON.parse(json);
      if (!appData.groups) appData.groups = [];
      if (!appData.files) appData.files = [];
    } else {
      appData = getDefaultData();
    }
  } catch (e) {
    appData = getDefaultData();
  }
}

// Initial empty default data
function getDefaultData() {
  return {
    groups: [],
    files: [],
    activeItemId: null,
    activeItemType: null
  };
}

function updateStorageStatus(text) {
  const statusEl = document.getElementById('storage-status-text');
  if (statusEl) statusEl.textContent = text;
}

// Convert Base64 Data URL to Blob Object
function dataURLtoBlob(dataurl) {
  if (!dataurl || !dataurl.includes(',')) return null;
  try {
    const arr = dataurl.split(',');
    const mimeMatch = arr[0].match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : 'application/pdf';
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
    return new Blob([u8arr], { type: mime });
  } catch (e) {
    console.error('Error converting dataURL to Blob:', e);
    return null;
  }
}

// Global modal state variables
let targetParentGroupId = null;

// Initialize app on DOM ready
document.addEventListener('DOMContentLoaded', async () => {
  await loadData();
  setupEventListeners();

  // Ensure all groups are expanded by default
  if (appData.groups) {
    appData.groups.forEach(g => g.expanded = true);
  }

  // Immediately render the left sidebar tree
  renderTree();

  // Auto-open last active file or first file if available
  if (appData.files && appData.files.length > 0) {
    const targetFile = appData.files.find(f => f.id === appData.activeItemId) || appData.files[0];
    openFile(targetFile.id);
  } else {
    showEmptyView();
  }
});

// Setup DOM Event Handlers
function setupEventListeners() {
  // Top group button
  document.getElementById('btn-add-top-group').addEventListener('click', () => {
    openGroupModal(null);
  });

  // Modal Confirm Buttons
  document.getElementById('btn-confirm-create-group').addEventListener('click', handleCreateGroup);
  document.getElementById('btn-confirm-create-note').addEventListener('click', handleCreateNote);
  document.getElementById('btn-confirm-upload-file').addEventListener('click', handleUploadFile);

  // Search input
  document.getElementById('search-input').addEventListener('input', (e) => {
    renderTree(e.target.value.trim().toLowerCase());
  });

  // Workspace Toolbar Actions
  document.getElementById('btn-edit-note').addEventListener('click', toggleEditNoteMode);
  document.getElementById('btn-save-note').addEventListener('click', saveNoteContent);
  document.getElementById('btn-download-file').addEventListener('click', downloadActiveFile);
  document.getElementById('btn-delete-active-item').addEventListener('click', deleteActiveItem);

  // Rich Formatting Toolbar Actions
  document.getElementById('btn-format-bold').addEventListener('click', () => formatDoc('bold'));
  document.getElementById('btn-format-italic').addEventListener('click', () => formatDoc('italic'));
  document.getElementById('btn-format-underline').addEventListener('click', () => formatDoc('underline'));
  document.getElementById('btn-format-checklist').addEventListener('click', () => formatChecklist());

  document.getElementById('font-family-select').addEventListener('change', (e) => {
    formatFontFamily(e.target.value);
  });

  document.getElementById('font-size-select').addEventListener('change', (e) => {
    formatFontSize(e.target.value);
  });

  // Event Delegation for Interactive Checkbox Checking
  const tabHost = document.getElementById('tab-panes-host');
  tabHost.addEventListener('change', (e) => {
    if (e.target && e.target.classList.contains('checklist-checkbox')) {
      handleCheckboxToggle(e.target);
    }
  });

  tabHost.addEventListener('click', (e) => {
    if (e.target && e.target.classList.contains('checklist-checkbox')) {
      setTimeout(() => handleCheckboxToggle(e.target), 0);
    }
  });

  // Smart Keydown Listener (Enter Key in Checklists & Ctrl Shortcuts)
  tabHost.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      handleEnterKeyInEditor(e);
    }
  });

  // Global Keyboard Shortcuts (Ctrl+B, Ctrl+I, Ctrl+U, Ctrl+L, Ctrl+S)
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey)) {
      const key = e.key.toLowerCase();
      if (key === 'b') {
        e.preventDefault();
        formatDoc('bold');
      } else if (key === 'i') {
        e.preventDefault();
        formatDoc('italic');
      } else if (key === 'u') {
        e.preventDefault();
        formatDoc('underline');
      } else if (key === 'l') {
        e.preventDefault();
        formatChecklist();
      } else if (key === 's') {
        e.preventDefault();
        saveNoteContent();
      }
    }
  });

  // File Picker change auto-fill display name
  document.getElementById('file-picker-input').addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) {
      document.getElementById('file-display-name').value = file.name;
    }
  });
}

// Top Tab Bar Manager
function renderTabs() {
  const container = document.getElementById('tabs-container');
  if (!container) return;
  container.innerHTML = '';

  openTabs.forEach(tab => {
    const tabEl = document.createElement('div');
    tabEl.className = `tab-item ${activeTabId === tab.id ? 'active' : ''}`;

    const iconSpan = document.createElement('span');
    iconSpan.className = 'tab-icon';
    iconSpan.textContent = tab.icon;

    const titleSpan = document.createElement('span');
    titleSpan.className = 'tab-title';
    titleSpan.textContent = tab.name;

    const closeBtn = document.createElement('button');
    closeBtn.className = 'tab-close-btn';
    closeBtn.innerHTML = '&times;';
    closeBtn.title = 'Close Tab';
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      closeTab(tab.id);
    });

    tabEl.appendChild(iconSpan);
    tabEl.appendChild(titleSpan);
    tabEl.appendChild(closeBtn);

    tabEl.addEventListener('click', () => {
      switchTab(tab.id);
    });

    container.appendChild(tabEl);
  });
}

function switchTab(tabId) {
  const tab = openTabs.find(t => t.id === tabId);
  if (!tab) return;

  activeTabId = tab.id;
  appData.activeItemId = tab.fileId;
  appData.activeItemType = 'file';

  renderTabs();
  renderTree();
  showTabPane(tab.id, tab.fileId);
}

function closeTab(tabId) {
  const index = openTabs.findIndex(t => t.id === tabId);
  if (index === -1) return;

  // Remove tab view pane from DOM
  const pane = document.getElementById('tab-pane-' + tabId);
  if (pane) pane.remove();

  openTabs.splice(index, 1);

  if (activeTabId === tabId) {
    if (openTabs.length > 0) {
      const nextTab = openTabs[Math.min(index, openTabs.length - 1)];
      switchTab(nextTab.id);
    } else {
      activeTabId = null;
      appData.activeItemId = null;
      renderTabs();
      showEmptyView();
      document.getElementById('workspace-actions').style.display = 'none';
    }
  } else {
    renderTabs();
  }
}

// Shows Dedicated Per-Tab View Pane
function showTabPane(tabId, fileId) {
  const file = appData.files.find(f => f.id === fileId);
  if (!file) {
    showEmptyView();
    return;
  }

  // Hide Empty View
  const emptyView = document.getElementById('view-empty');
  if (emptyView) emptyView.classList.remove('active');

  // Hide all tab view panes
  document.querySelectorAll('.tab-view-pane').forEach(p => p.classList.remove('active'));

  // Update Breadcrumb
  updateBreadcrumb(getFilePathNames(file));
  document.getElementById('workspace-actions').style.display = 'flex';

  let pane = document.getElementById('tab-pane-' + tabId);

  // If pane does NOT exist yet, create and render it
  if (!pane) {
    pane = document.createElement('div');
    pane.id = 'tab-pane-' + tabId;
    pane.className = 'tab-view-pane active';

    if (file.type === 'note') {
      pane.innerHTML = `
        <div class="note-editor-wrapper">
          <input type="text" id="note-title-${tabId}" class="note-title" value="${escapeHtml(file.name)}" readonly />
          <div id="note-content-${tabId}" class="note-body-rich" contenteditable="false">${file.content || ''}</div>
        </div>
      `;
    } else if (file.type === 'image') {
      pane.innerHTML = `
        <div class="image-viewer-wrapper">
          <img src="${file.dataUrl || ''}" alt="School Diagram" />
        </div>
      `;
    } else if (file.type === 'pdf') {
      let targetUrl = file.dataUrl || '#';
      const blob = dataURLtoBlob(file.dataUrl);
      if (blob) {
        targetUrl = URL.createObjectURL(blob);
      }

      pane.innerHTML = `
        <div class="pdf-viewer-wrapper">
          <div class="pdf-header-bar">
            <span>${escapeHtml(file.name)}</span>
            <a class="btn btn-secondary" target="_blank" href="${targetUrl}">↗️ Open in New Tab</a>
          </div>
          <object data="${targetUrl}" type="application/pdf" width="100%" height="100%">
            <div class="pdf-fallback-card">
              <div class="file-icon-large">📕</div>
              <h3>${escapeHtml(file.name)}</h3>
              <p>Click below to open or download this PDF document.</p>
              <div style="display: flex; gap: 12px; justify-content: center; margin-top: 16px;">
                <a class="btn btn-primary" target="_blank" href="${targetUrl}">Open PDF in New Tab</a>
                <button class="btn btn-secondary" onclick="downloadActiveFile()">Download PDF</button>
              </div>
            </div>
          </object>
        </div>
      `;
    } else {
      pane.innerHTML = `
        <div class="generic-file-card">
          <div class="file-icon-large">📄</div>
          <h2>${escapeHtml(file.name)}</h2>
          <p class="meta-info">Stored File • ${file.size || 'Unknown Size'}</p>
          <button class="btn btn-primary" onclick="downloadActiveFile()">Download File</button>
        </div>
      `;
    }

    document.getElementById('tab-panes-host').appendChild(pane);
  } else {
    pane.classList.add('active');
  }

  // Update Toolbar Action buttons for current tab
  if (file.type === 'note') {
    document.getElementById('btn-edit-note').style.display = 'inline-block';
    document.getElementById('btn-save-note').style.display = 'none';
  } else {
    document.getElementById('btn-edit-note').style.display = 'none';
    document.getElementById('btn-save-note').style.display = 'none';
  }
}

function showEmptyView() {
  document.querySelectorAll('.tab-view-pane').forEach(p => p.classList.remove('active'));
  const emptyView = document.getElementById('view-empty');
  if (emptyView) emptyView.classList.add('active');
  document.getElementById('workspace-actions').style.display = 'none';
}

function escapeHtml(text) {
  if (!text) return '';
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// Handle Smart Enter Key Press in Note Editor (Guarantees going DOWN to the next line)
function handleEnterKeyInEditor(e) {
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount) return;

  let node = selection.anchorNode;
  if (!node) return;

  const itemEl = node.nodeType === 1 ? node.closest('.checklist-item') : node.parentElement?.closest('.checklist-item');

  if (itemEl) {
    e.preventDefault();
    const label = itemEl.querySelector('.checklist-label');
    const textContent = label ? label.textContent.replace(/\u200B/g, '').trim() : '';

    // If Enter pressed on an empty checklist item, convert back to standard paragraph
    if (!textContent) {
      const p = document.createElement('div');
      p.innerHTML = '<br>';
      itemEl.parentNode.replaceChild(p, itemEl);

      const range = document.createRange();
      range.setStart(p, 0);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
      return;
    }

    // Insert new clean checklist item right below going DOWN
    const newItem = document.createElement('div');
    newItem.className = 'checklist-item';
    newItem.innerHTML = '<input type="checkbox" class="checklist-checkbox"><div class="checklist-label" contenteditable="true"></div>';

    if (itemEl.nextSibling) {
      itemEl.parentNode.insertBefore(newItem, itemEl.nextSibling);
    } else {
      itemEl.parentNode.appendChild(newItem);
    }

    // Focus the new label on the next line below
    const newLabel = newItem.querySelector('.checklist-label');
    if (newLabel) {
      newLabel.focus();
    }
  }
}

// Handle Interactive Checkbox Checking
function handleCheckboxToggle(checkbox) {
  const label = checkbox.nextElementSibling;
  if (checkbox.checked) {
    checkbox.setAttribute('checked', 'checked');
    if (label && label.classList.contains('checklist-label')) {
      label.classList.add('completed');
    }
  } else {
    checkbox.removeAttribute('checked');
    if (label && label.classList.contains('checklist-label')) {
      label.classList.remove('completed');
    }
  }
  saveNoteContent();
}

// Convert Selected Text or Current Cursor into Interactive Checklist Items (Ctrl+L)
function formatChecklist() {
  const activePane = document.querySelector('.tab-view-pane.active');
  const noteContent = activePane ? activePane.querySelector('.note-body-rich') : null;
  if (!noteContent) return;

  const selection = window.getSelection();
  let selectedText = '';

  if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
    selectedText = selection.toString();
  }

  const lines = selectedText ? selectedText.split(/\r?\n/) : [''];
  let checklistHtml = '';

  lines.forEach(line => {
    const cleanLine = line.trim();
    checklistHtml += `<div class="checklist-item"><input type="checkbox" class="checklist-checkbox"><div class="checklist-label" contenteditable="true">${cleanLine}</div></div>`;
  });

  if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
    const range = selection.getRangeAt(0);
    range.deleteContents();
    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = checklistHtml;

    const frag = document.createDocumentFragment();
    let node;
    while ((node = tempDiv.firstChild)) {
      frag.appendChild(node);
    }
    range.insertNode(frag);
  } else {
    noteContent.focus();
    document.execCommand('insertHTML', false, checklistHtml);
  }
}

// Rich Text Formatting Helper Commands
function formatDoc(cmd, value = null) {
  const activePane = document.querySelector('.tab-view-pane.active');
  const noteContent = activePane ? activePane.querySelector('.note-body-rich') : null;
  if (noteContent) {
    noteContent.focus();
    document.execCommand(cmd, false, value);
  }
}

function formatFontFamily(fontFamily) {
  const activePane = document.querySelector('.tab-view-pane.active');
  const noteContent = activePane ? activePane.querySelector('.note-body-rich') : null;
  if (noteContent) {
    if (noteContent.getAttribute('contenteditable') === 'true') {
      document.execCommand('fontName', false, fontFamily);
    } else {
      noteContent.style.fontFamily = fontFamily;
    }
  }
}

function formatFontSize(fontSize) {
  const activePane = document.querySelector('.tab-view-pane.active');
  const noteContent = activePane ? activePane.querySelector('.note-body-rich') : null;
  if (noteContent) {
    if (noteContent.getAttribute('contenteditable') === 'true') {
      const selection = window.getSelection();
      if (selection && selection.rangeCount > 0 && !selection.isCollapsed) {
        const span = document.createElement('span');
        span.style.fontSize = fontSize;
        const range = selection.getRangeAt(0);
        range.surroundContents(span);
      } else {
        noteContent.style.fontSize = fontSize;
      }
    } else {
      noteContent.style.fontSize = fontSize;
    }
  }
}

// Renders the recursive Tree Navigation in Sidebar
function renderTree(searchFilter = '') {
  const container = document.getElementById('tree-container');
  if (!container) return;
  container.innerHTML = '';

  const groups = appData.groups || [];
  const files = appData.files || [];

  // Get root groups (no parent)
  const rootGroups = groups.filter(g => !g.parentId);
  // Get root files (no parent)
  const rootFiles = files.filter(f => !f.parentId);

  // Render Root Groups
  rootGroups.forEach(group => {
    const groupNode = createGroupNode(group, searchFilter);
    container.appendChild(groupNode);
  });

  // Render Root Files directly in Sidebar
  rootFiles.forEach(file => {
    const fileNode = createFileNode(file);
    if (searchFilter && !file.name.toLowerCase().includes(searchFilter)) {
      fileNode.style.display = 'none';
    }
    container.appendChild(fileNode);
  });

  // Fail-safe: If groups are empty but user uploaded files without parentId match, render all files
  if (rootGroups.length === 0 && rootFiles.length === 0 && files.length > 0) {
    files.forEach(file => {
      const fileNode = createFileNode(file);
      if (searchFilter && !file.name.toLowerCase().includes(searchFilter)) {
        fileNode.style.display = 'none';
      }
      container.appendChild(fileNode);
    });
  }
}

// Create Group Node Element (Recursive)
function createGroupNode(group, searchFilter) {
  const wrapper = document.createElement('div');
  wrapper.className = 'tree-group-wrapper';

  const groups = appData.groups || [];
  const files = appData.files || [];

  const childGroups = groups.filter(g => g.parentId === group.id);
  const childFiles = files.filter(f => f.parentId === group.id);

  // Apply search filtering
  if (searchFilter) {
    const matchesGroup = group.name.toLowerCase().includes(searchFilter);
    const hasMatchingChild = childFiles.some(f => f.name.toLowerCase().includes(searchFilter));
    if (!matchesGroup && !hasMatchingChild) {
      wrapper.style.display = 'none';
    }
  }

  // Group Header Row
  const itemEl = document.createElement('div');
  itemEl.className = `tree-item ${appData.activeItemId === group.id ? 'active' : ''}`;

  const leftDiv = document.createElement('div');
  leftDiv.className = 'tree-item-left';

  const toggleArrow = document.createElement('span');
  toggleArrow.className = `toggle-arrow ${group.expanded ? 'expanded' : ''}`;
  toggleArrow.textContent = '▶';

  toggleArrow.addEventListener('click', (e) => {
    e.stopPropagation();
    group.expanded = !group.expanded;
    saveData();
    renderTree(searchFilter);
  });

  const iconSpan = document.createElement('span');
  iconSpan.className = 'item-icon';
  iconSpan.textContent = group.expanded ? '📂' : '📁';

  const labelSpan = document.createElement('span');
  labelSpan.className = 'item-label';
  labelSpan.textContent = group.name;

  leftDiv.appendChild(toggleArrow);
  leftDiv.appendChild(iconSpan);
  leftDiv.appendChild(labelSpan);

  // Inline Actions Bar (Hover)
  const actionsDiv = document.createElement('div');
  actionsDiv.className = 'item-actions';

  const addSubGroupBtn = document.createElement('button');
  addSubGroupBtn.className = 'action-icon-btn';
  addSubGroupBtn.title = 'Add Sub-Group';
  addSubGroupBtn.textContent = '+📁';
  addSubGroupBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openGroupModal(group.id);
  });

  const addNoteBtn = document.createElement('button');
  addNoteBtn.className = 'action-icon-btn';
  addNoteBtn.title = 'Add Note';
  addNoteBtn.textContent = '+📝';
  addNoteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openNoteModal(group.id);
  });

  const uploadFileBtn = document.createElement('button');
  uploadFileBtn.className = 'action-icon-btn';
  uploadFileBtn.title = 'Upload File';
  uploadFileBtn.textContent = '+📄';
  uploadFileBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    openUploadModal(group.id);
  });

  const deleteBtn = document.createElement('button');
  deleteBtn.className = 'action-icon-btn';
  deleteBtn.title = 'Delete Group';
  deleteBtn.textContent = '🗑️';
  deleteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    deleteGroup(group.id);
  });

  actionsDiv.appendChild(addSubGroupBtn);
  actionsDiv.appendChild(addNoteBtn);
  actionsDiv.appendChild(uploadFileBtn);
  actionsDiv.appendChild(deleteBtn);

  itemEl.appendChild(leftDiv);
  itemEl.appendChild(actionsDiv);

  itemEl.addEventListener('click', () => {
    group.expanded = !group.expanded;
    appData.activeItemId = group.id;
    appData.activeItemType = 'group';
    saveData();
    renderTree(searchFilter);
    updateBreadcrumb([group.name]);
    showEmptyView();
  });

  wrapper.appendChild(itemEl);

  // Children Container
  const childrenDiv = document.createElement('div');
  childrenDiv.className = `tree-children ${group.expanded ? 'expanded' : ''}`;

  childGroups.forEach(subGroup => {
    childrenDiv.appendChild(createGroupNode(subGroup, searchFilter));
  });

  childFiles.forEach(file => {
    childrenDiv.appendChild(createFileNode(file));
  });

  wrapper.appendChild(childrenDiv);

  return wrapper;
}

// Helper to get Icon
function getFileIcon(type) {
  if (type === 'note') return '📝';
  if (type === 'image') return '🖼️';
  if (type === 'pdf') return '📕';
  return '📄';
}

// Create File Node Element
function createFileNode(file) {
  const itemEl = document.createElement('div');
  itemEl.className = `tree-item ${appData.activeItemId === file.id ? 'active' : ''}`;

  const leftDiv = document.createElement('div');
  leftDiv.className = 'tree-item-left';

  const iconSpan = document.createElement('span');
  iconSpan.className = 'item-icon';
  iconSpan.textContent = getFileIcon(file.type);

  const labelSpan = document.createElement('span');
  labelSpan.className = 'item-label';
  labelSpan.textContent = file.name;

  leftDiv.appendChild(iconSpan);
  leftDiv.appendChild(labelSpan);

  const actionsDiv = document.createElement('div');
  actionsDiv.className = 'item-actions';

  const deleteBtn = document.createElement('button');
  deleteBtn.className = 'action-icon-btn';
  deleteBtn.title = 'Delete File';
  deleteBtn.textContent = '🗑️';
  deleteBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    deleteFile(file.id);
  });

  actionsDiv.appendChild(deleteBtn);

  itemEl.appendChild(leftDiv);
  itemEl.appendChild(actionsDiv);

  itemEl.addEventListener('click', () => {
    appData.activeItemId = file.id;
    appData.activeItemType = 'file';
    saveData();
    renderTree();
    openFile(file.id);
  });

  return itemEl;
}

// Opens a File and creates/activates its Tab
function openFile(fileId) {
  const file = appData.files.find(f => f.id === fileId);
  if (!file) {
    showEmptyView();
    return;
  }

  // Check if tab already exists
  let tab = openTabs.find(t => t.fileId === fileId);
  if (!tab) {
    tab = {
      id: 'tab_' + Date.now(),
      fileId: fileId,
      name: file.name,
      icon: getFileIcon(file.type)
    };
    openTabs.push(tab);
  }

  activeTabId = tab.id;
  renderTabs();
  showTabPane(tab.id, fileId);
}

// Breadcrumb Path Generator
function getFilePathNames(file) {
  const path = [file.name];
  let currentParentId = file.parentId;

  while (currentParentId) {
    const parentGroup = appData.groups.find(g => g.id === currentParentId);
    if (parentGroup) {
      path.unshift(parentGroup.name);
      currentParentId = parentGroup.parentId;
    } else {
      break;
    }
  }

  return path;
}

function updateBreadcrumb(names) {
  const container = document.getElementById('breadcrumb-container');
  container.innerHTML = '<span class="breadcrumb-item breadcrumb-root">School Hub</span>';

  names.forEach(name => {
    const sep = document.createElement('span');
    sep.className = 'breadcrumb-separator';
    sep.textContent = '>';

    const item = document.createElement('span');
    item.className = 'breadcrumb-item';
    item.textContent = name;

    container.appendChild(sep);
    container.appendChild(item);
  });
}

// Edit / Save Note Logic
function setNoteEditable(editable) {
  const activePane = document.querySelector('.tab-view-pane.active');
  if (!activePane) return;

  const titleInput = activePane.querySelector('.note-title');
  const richContent = activePane.querySelector('.note-body-rich');

  if (titleInput && richContent) {
    if (editable) {
      titleInput.removeAttribute('readonly');
      richContent.setAttribute('contenteditable', 'true');
      richContent.focus();
    } else {
      titleInput.setAttribute('readonly', 'true');
      richContent.setAttribute('contenteditable', 'false');
    }
  }
}

function toggleEditNoteMode() {
  setNoteEditable(true);
  document.getElementById('btn-edit-note').style.display = 'none';
  document.getElementById('btn-save-note').style.display = 'inline-block';
}

function saveNoteContent() {
  const file = appData.files.find(f => f.id === appData.activeItemId);
  const activePane = document.querySelector('.tab-view-pane.active');

  if (file && file.type === 'note' && activePane) {
    const titleInput = activePane.querySelector('.note-title');
    const richContent = activePane.querySelector('.note-body-rich');

    if (titleInput && richContent) {
      file.name = titleInput.value.trim() || 'Untitled_Note.txt';
      file.content = richContent.innerHTML;
      file.updatedAt = new Date().toLocaleTimeString() + ' ' + new Date().toLocaleDateString();

      // Update active tab name if open
      const activeTab = openTabs.find(t => t.id === activeTabId);
      if (activeTab) {
        activeTab.name = file.name;
        renderTabs();
      }

      saveData();
      renderTree();

      setNoteEditable(false);
      document.getElementById('btn-edit-note').style.display = 'inline-block';
      document.getElementById('btn-save-note').style.display = 'none';
    }
  }
}

// Download Active File
function downloadActiveFile() {
  const file = appData.files.find(f => f.id === appData.activeItemId);
  if (!file) return;

  const a = document.createElement('a');
  if (file.type === 'note') {
    const blob = new Blob([file.content || ''], { type: 'text/html' });
    a.href = URL.createObjectURL(blob);
  } else {
    const blob = dataURLtoBlob(file.dataUrl);
    if (blob) {
      a.href = URL.createObjectURL(blob);
    } else {
      a.href = file.dataUrl || '#';
    }
  }
  a.download = file.name;
  a.click();
}

// Modal Handlers
function openModal(modalId) {
  document.getElementById(modalId).classList.add('active');
}

function closeModal(modalId) {
  document.getElementById(modalId).classList.remove('active');
}

function openGroupModal(parentId) {
  targetParentGroupId = parentId;
  document.getElementById('group-name-input').value = '';
  document.getElementById('modal-group-title').textContent = parentId ? 'Create Sub-Group' : 'Create Subject Group';
  openModal('modal-group');
}

function handleCreateGroup() {
  const nameInput = document.getElementById('group-name-input').value.trim();
  if (!nameInput) return;

  const newGroup = {
    id: 'group_' + Date.now(),
    name: nameInput,
    parentId: targetParentGroupId,
    expanded: true
  };

  appData.groups.push(newGroup);
  appData.activeItemId = newGroup.id;
  appData.activeItemType = 'group';

  saveData();
  renderTree();
  closeModal('modal-group');
}

function openNoteModal(parentId) {
  targetParentGroupId = parentId;
  document.getElementById('new-note-title').value = '';
  document.getElementById('new-note-content').value = '';
  openModal('modal-note');
}

function handleCreateNote() {
  const title = document.getElementById('new-note-title').value.trim() || 'Class_Note_' + new Date().toLocaleDateString() + '.txt';
  const rawContent = document.getElementById('new-note-content').value;
  const formattedContent = `<p>${rawContent.replace(/\n/g, '<br>')}</p>`;

  const newNote = {
    id: 'file_' + Date.now(),
    name: title,
    parentId: targetParentGroupId,
    type: 'note',
    content: formattedContent,
    updatedAt: new Date().toLocaleDateString()
  };

  appData.files.push(newNote);
  appData.activeItemId = newNote.id;
  appData.activeItemType = 'file';

  saveData();
  renderTree();
  closeModal('modal-note');
  openFile(newNote.id);
}

function openUploadModal(parentId) {
  targetParentGroupId = parentId;
  document.getElementById('file-picker-input').value = '';
  document.getElementById('file-display-name').value = '';
  openModal('modal-upload');
}

function handleUploadFile() {
  const fileInput = document.getElementById('file-picker-input');
  const file = fileInput.files[0];
  if (!file) return;

  const customName = document.getElementById('file-display-name').value.trim() || file.name;
  const reader = new FileReader();

  reader.onload = function (e) {
    const dataUrl = e.target.result;
    let fileType = 'file';
    if (file.type.startsWith('image/')) fileType = 'image';
    else if (file.type === 'application/pdf' || customName.toLowerCase().endsWith('.pdf')) fileType = 'pdf';

    const newFile = {
      id: 'file_' + Date.now(),
      name: customName,
      parentId: targetParentGroupId,
      type: fileType,
      dataUrl: dataUrl,
      size: (file.size / 1024).toFixed(1) + ' KB',
      updatedAt: new Date().toLocaleDateString()
    };

    appData.files.push(newFile);
    appData.activeItemId = newFile.id;
    appData.activeItemType = 'file';

    saveData();
    renderTree();
    closeModal('modal-upload');
    openFile(newFile.fileId || newFile.id);
  };

  reader.readAsDataURL(file);
}

// Delete Logic
function deleteGroup(groupId) {
  if (!confirm('Are you sure you want to delete this group and all its contents?')) return;

  // Recursive delete group children
  function removeGroupAndChildren(id) {
    const childGroups = appData.groups.filter(g => g.parentId === id);
    childGroups.forEach(cg => removeGroupAndChildren(cg.id));

    appData.files = appData.files.filter(f => f.parentId !== id);
    appData.groups = appData.groups.filter(g => g.id !== id);
  }

  removeGroupAndChildren(groupId);
  appData.activeItemId = null;

  saveData();
  renderTree();
  showEmptyView();
  document.getElementById('workspace-actions').style.display = 'none';
}

function deleteFile(fileId) {
  if (!confirm('Are you sure you want to delete this file?')) return;

  // Remove tabs associated with deleted file
  const tabToDelete = openTabs.find(t => t.fileId === fileId);
  if (tabToDelete) {
    const pane = document.getElementById('tab-pane-' + tabToDelete.id);
    if (pane) pane.remove();
    openTabs = openTabs.filter(t => t.id !== tabToDelete.id);
  }

  appData.files = appData.files.filter(f => f.id !== fileId);
  if (appData.activeItemId === fileId) {
    appData.activeItemId = null;
    if (openTabs.length > 0) {
      switchTab(openTabs[0].id);
    } else {
      activeTabId = null;
      renderTabs();
      showEmptyView();
      document.getElementById('workspace-actions').style.display = 'none';
    }
  } else {
    renderTabs();
  }

  saveData();
  renderTree();
}

function deleteActiveItem() {
  if (appData.activeItemId && appData.activeItemType === 'file') {
    deleteFile(appData.activeItemId);
  } else if (appData.activeItemId && appData.activeItemType === 'group') {
    deleteGroup(appData.activeItemId);
  }
}
