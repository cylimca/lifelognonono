// app.js - Life Tracker PWA 主逻辑
(function () {
    'use strict';

    const DB_NAME = 'LifeTrackerDB';
    const DB_VERSION = 1;

    let db;
    let currentGameId = null;
    let currentBookId = null;
    let currentBookshelfId = null;
    let isSelectingBooks = false;
    let selectedBookIds = new Set();
    let isSubmitting = false; // 防重复提交

    // ==========================================
    // IndexedDB 封装
    // ==========================================
    function initDB() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(DB_NAME, DB_VERSION);

            request.onerror = () => {
                console.error('IndexedDB 打开失败', request.error);
                reject(request.error);
            };
            request.onsuccess = () => {
                db = request.result;
                resolve(db);
            };
            request.onupgradeneeded = (event) => {
                const database = event.target.result;

                if (!database.objectStoreNames.contains('games')) {
                    const gameStore = database.createObjectStore('games', {
                        keyPath: 'id',
                        autoIncrement: true,
                    });
                    gameStore.createIndex('streak', 'streak');
                }

                if (!database.objectStoreNames.contains('books')) {
                    const bookStore = database.createObjectStore('books', {
                        keyPath: 'id',
                        autoIncrement: true,
                    });
                    bookStore.createIndex('status', 'status');
                    bookStore.createIndex('bookshelf', 'bookshelf');
                }

                if (!database.objectStoreNames.contains('bookshelves')) {
                    database.createObjectStore('bookshelves', {
                        keyPath: 'id',
                        autoIncrement: true,
                    });
                }
            };
        });
    }

    const dbOps = {
        getAll(storeName) {
            return new Promise((resolve, reject) => {
                try {
                    const tx = db.transaction(storeName, 'readonly');
                    const store = tx.objectStore(storeName);
                    const req = store.getAll();
                    req.onsuccess = () => resolve(req.result);
                    req.onerror = () => reject(req.error);
                } catch (e) {
                    reject(e);
                }
            });
        },

        add(storeName, data) {
            return new Promise((resolve, reject) => {
                try {
                    const tx = db.transaction(storeName, 'readwrite');
                    const store = tx.objectStore(storeName);
                    const req = store.add(data);
                    req.onsuccess = () => resolve(req.result);
                    req.onerror = () => reject(req.error);
                } catch (e) {
                    reject(e);
                }
            });
        },

        put(storeName, data) {
            return new Promise((resolve, reject) => {
                try {
                    const tx = db.transaction(storeName, 'readwrite');
                    const store = tx.objectStore(storeName);
                    const req = store.put(data);
                    req.onsuccess = () => resolve(req.result);
                    req.onerror = () => reject(req.error);
                } catch (e) {
                    reject(e);
                }
            });
        },

        delete(storeName, id) {
            return new Promise((resolve, reject) => {
                try {
                    const tx = db.transaction(storeName, 'readwrite');
                    const store = tx.objectStore(storeName);
                    const req = store.delete(id);
                    req.onsuccess = () => resolve();
                    req.onerror = () => reject(req.error);
                } catch (e) {
                    reject(e);
                }
            });
        },

        get(storeName, id) {
            return new Promise((resolve, reject) => {
                try {
                    const tx = db.transaction(storeName, 'readonly');
                    const store = tx.objectStore(storeName);
                    const req = store.get(id);
                    req.onsuccess = () => resolve(req.result);
                    req.onerror = () => reject(req.error);
                } catch (e) {
                    reject(e);
                }
            });
        },

        async getByIndex(storeName, indexName, value) {
            return new Promise((resolve, reject) => {
                try {
                    const tx = db.transaction(storeName, 'readonly');
                    const store = tx.objectStore(storeName);
                    const index = store.index(indexName);
                    const req = index.getAll(value);
                    req.onsuccess = () => resolve(req.result);
                    req.onerror = () => reject(req.error);
                } catch (e) {
                    reject(e);
                }
            });
        },
    };

    // ==========================================
    // 初始数据
    // ==========================================
    async function seedDefaultData() {
        try {
            const games = await dbOps.getAll('games');
            if (games.length === 0) {
                await dbOps.add('games', {
                    name: '原神',
                    streak: 5,
                    notes: '',
                    createdAt: Date.now(),
                });
                await dbOps.add('games', {
                    name: '星穹铁道',
                    streak: 12,
                    notes: '',
                    createdAt: Date.now(),
                });
            }

            const shelves = await dbOps.getAll('bookshelves');
            if (shelves.length === 0) {
                await dbOps.add('bookshelves', { name: '全部' });
                await dbOps.add('bookshelves', { name: '想读' });
                await dbOps.add('bookshelves', { name: '在读' });
                await dbOps.add('bookshelves', { name: '已读' });
            }
        } catch (e) {
            console.error('初始化数据失败', e);
        }
    }

    // ==========================================
    // DOM 元素缓存
    // ==========================================
    const $ = (id) => document.getElementById(id);

    const el = {
        backBtn: $('backBtn'),
        pageTitle: $('pageTitle'),
        addBtn: $('addBtn'),
        gamesList: $('gamesList'),
        checkInBtn: $('checkInBtn'),
        gameDetailPage: $('gameDetailPage'),
        gameName: $('gameName'),
        streakCount: $('streakCount'),
        decreaseStreak: $('decreaseStreak'),
        increaseStreak: $('increaseStreak'),
        gameNotes: $('gameNotes'),
        deleteGameBtn: $('deleteGameBtn'),
        saveGameBtn: $('saveGameBtn'),
        booksList: $('booksList'),
        segments: document.querySelectorAll('.segment'),
        bookDetailPage: $('bookDetailPage'),
        bookTitle: $('bookTitle'),
        bookAuthor: $('bookAuthor'),
        bookProgress: $('bookProgress'),
        progressValue: $('progressValue'),
        bookBookshelf: $('bookBookshelf'),
        bookNotes: $('bookNotes'),
        deleteBookBtn: $('deleteBookBtn'),
        saveBookBtn: $('saveBookBtn'),
        bookshelvesList: $('bookshelvesList'),
        bookshelfDetailPage: $('bookshelfDetailPage'),
        bookshelfName: $('bookshelfName'),
        editBookshelfBtn: $('editBookshelfBtn'),
        bookshelfBooksList: $('bookshelfBooksList'),
        selectionBar: $('selectionBar'),
        selectedCount: $('selectedCount'),
        cancelSelectionBtn: $('cancelSelectionBtn'),
        moveSelectedBtn: $('moveSelectedBtn'),
        darkModeToggle: $('darkModeToggle'),
        hapticToggle: $('hapticToggle'),
        totalHours: $('totalHours'),
        longestStreak: $('longestStreak'),
        toast: $('toast'),
        tabItems: document.querySelectorAll('.tab-item'),
        addBookBtn: $('addBookBtn'),
        addBookshelfBtn: $('addBookshelfBtn'),
    };

    // ==========================================
    // Toast 提示
    // ==========================================
    let toastTimer = null;
    function showToast(msg, duration = 2000) {
        if (toastTimer) clearTimeout(toastTimer);
        el.toast.textContent = msg;
        el.toast.classList.remove('hidden');
        el.toast.classList.add('show');
        toastTimer = setTimeout(() => {
            el.toast.classList.remove('show');
            setTimeout(() => el.toast.classList.add('hidden'), 300);
        }, duration);
    }

    // ==========================================
    // 震动反馈
    // ==========================================
    function haptic(pattern = 10) {
        if (!localStorage.getItem('hapticEnabled')) return;
        try {
            if (navigator.vibrate) navigator.vibrate(pattern);
        } catch (_) {}
    }

    // ==========================================
    // 页面路由（简化版）
    // ==========================================
    let currentPage = 'gamesPage';

    function navigateTo(pageId) {
        document.querySelectorAll('.page').forEach((p) => p.classList.remove('active'));
        const target = $(pageId);
        if (target) target.classList.add('active');

        // 更新 tab bar 状态
        el.tabItems.forEach((tab) => {
            const isActive = tab.dataset.page === pageId;
            tab.classList.toggle('active', isActive);
            tab.setAttribute('aria-selected', isActive);
        });

        // 头部标题 + backBtn + addBtn
        const titles = {
            gamesPage: '游戏管理',
            booksPage: '书库',
            bookshelvesPage: '书单',
            settingsPage: '设置',
            gameDetailPage: currentGameId ? '编辑游戏' : '新增游戏',
            bookDetailPage: currentBookId ? '编辑书籍' : '新增书籍',
            bookshelfDetailPage: '书单详情',
        };

        el.pageTitle.textContent = titles[pageId] || '';

        const showBack = ['gameDetailPage', 'bookDetailPage', 'bookshelfDetailPage'].includes(pageId);
        el.backBtn.style.visibility = showBack ? 'visible' : 'hidden';

        const showAdd = ['gamesPage', 'booksPage', 'bookshelvesPage'].includes(pageId);
        el.addBtn.style.display = showAdd ? '' : 'none';

        // 退出选择模式
        if (!['bookshelfDetailPage'].includes(pageId)) {
            exitSelectionMode();
        }

        currentPage = pageId;
    }

    function goBack() {
        const backMap = {
            gameDetailPage: 'gamesPage',
            bookDetailPage: 'booksPage',
            bookshelfDetailPage: 'bookshelvesPage',
        };
        navigateTo(backMap[currentPage] || 'gamesPage');
    }

    // ==========================================
    // 渲染：游戏列表
    // ==========================================
    async function renderGames() {
        const games = await dbOps.getAll('games');
        if (games.length === 0) {
            el.gamesList.innerHTML =
                '<div class="empty-state">还没有游戏，戳 + 添加第一个🎮</div>';
            return;
        }
        el.gamesList.innerHTML = games
            .map(
                (g) => `
            <div class="list-item" data-id="${g.id}" role="button" tabindex="0">
                <div>
                    <div class="item-title">${escapeHtml(g.name)}</div>
                    <div class="item-subtitle">最后打卡: ${g.lastCheckIn ? formatDate(g.lastCheckIn) : '未打卡'}</div>
                </div>
                <div class="item-right">
                    ${g.streak > 0 ? `<span class="streak-badge">🔥 ${g.streak}天</span>` : ''}
                    <span>›</span>
                </div>
            </div>`
            )
            .join('');

        el.gamesList.querySelectorAll('.list-item').forEach((item) => {
            item.addEventListener('click', () => openGameDetail(+item.dataset.id));
            item.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') openGameDetail(+item.dataset.id);
            });
        });
    }

    // ==========================================
    // 渲染：书籍列表
    // ==========================================
    let currentBookFilter = 'all';

    async function renderBooks() {
        const books = await dbOps.getAll('books');
        const filtered =
            currentBookFilter === 'all'
                ? books
                : books.filter((b) => b.status === currentBookFilter);

        if (filtered.length === 0) {
            el.booksList.innerHTML =
                '<div class="empty-state">这个分类还没有书，戳 + 添加📖</div>';
            return;
        }

        el.booksList.innerHTML = filtered
            .map((b) => {
                const statusLabel = { unread: '想读', reading: '在读', read: '已读' };
                return `
            <div class="list-item" data-id="${b.id}" role="button" tabindex="0">
                <div>
                    <div class="item-title">${escapeHtml(b.title)}</div>
                    <div class="item-subtitle">${escapeHtml(b.author || '未知作者')} · ${statusLabel[b.status] || '未分类'}</div>
                </div>
                <div class="item-right">
                    <span>›</span>
                </div>
            </div>`;
            })
            .join('');

        el.booksList.querySelectorAll('.list-item').forEach((item) => {
            item.addEventListener('click', () => openBookDetail(+item.dataset.id));
            item.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') openBookDetail(+item.dataset.id);
            });
        });
    }

    // ==========================================
    // 渲染：书单列表
    // ==========================================
    async function renderBookshelves() {
        const shelves = await dbOps.getAll('bookshelves');
        if (shelves.length === 0) {
            el.bookshelvesList.innerHTML =
                '<div class="empty-state">还没有书单，戳 + 创建📚</div>';
            return;
        }

        const books = await dbOps.getAll('books');

        el.bookshelvesList.innerHTML = shelves
            .map((s) => {
                const count = s.name === '全部' ? books.length : books.filter((b) => b.bookshelf === s.id).length;
                return `
            <div class="list-item" data-id="${s.id}" role="button" tabindex="0">
                <div class="item-title">${escapeHtml(s.name)}</div>
                <div class="item-right">
                    <span class="item-subtitle">${count}本</span>
                    <span>›</span>
                </div>
            </div>`;
            })
            .join('');

        el.bookshelvesList.querySelectorAll('.list-item').forEach((item) => {
            item.addEventListener('click', () => openBookshelfDetail(+item.dataset.id));
            item.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') openBookshelfDetail(+item.dataset.id);
            });
        });
    }

    // ==========================================
    // 渲染：书单内书籍（含多选）
    // ==========================================
    async function renderBookshelfBooks() {
        if (!currentBookshelfId) return;
        const books = await dbOps.getAll('books');
        const filtered = books.filter((b) => b.bookshelf === currentBookshelfId);

        if (filtered.length === 0) {
            el.bookshelfBooksList.innerHTML =
                '<div class="empty-state">这个书单是空的</div>';
            return;
        }

        el.bookshelfBooksList.innerHTML = filtered
            .map((b) => {
                const isSelected = selectedBookIds.has(b.id);
                return `
            <div class="list-item ${isSelected ? 'selected' : ''}" data-id="${b.id}" role="checkbox" aria-checked="${isSelected}" tabindex="0">
                <div>
                    <div class="item-title">${escapeHtml(b.title)}</div>
                    <div class="item-subtitle">${escapeHtml(b.author || '未知作者')}</div>
                </div>
                <div class="item-right">
                    ${isSelected ? '<span>✓</span>' : ''}
                </div>
            </div>`;
            })
            .join('');

        el.bookshelfBooksList.querySelectorAll('.list-item').forEach((item) => {
            item.addEventListener('click', () => toggleBookSelection(+item.dataset.id));
            item.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') toggleBookSelection(+item.dataset.id);
            });
        });
    }

    // ==========================================
    // 渲染：书单下拉选项
    // ==========================================
    async function populateBookshelfSelect(selectedId) {
        const shelves = await dbOps.getAll('bookshelves');
        el.bookBookshelf.innerHTML = shelves
            .map((s) => `<option value="${s.id}" ${s.id === selectedId ? 'selected' : ''}>${escapeHtml(s.name)}</option>`)
            .join('');
    }

    // ==========================================
    // 渲染：统计数据
    // ==========================================
    async function renderStats() {
        try {
            const books = await dbOps.getAll('books');
            const games = await dbOps.getAll('games');

            // 阅读小时：进度换算（假设每本平均 10 小时）
            const totalPages = books.reduce((sum, b) => sum + (b.progress || 0), 0);
            const totalHours = Math.round((totalPages / 100) * books.length * 10);
            el.totalHours.textContent = totalHours;

            // 最长连击
            const longest = games.reduce((max, g) => Math.max(max, g.streak || 0), 0);
            el.longestStreak.textContent = longest;
        } catch (_) {}
    }

    // ==========================================
    // 打开详情页
    // ==========================================
    async function openGameDetail(id) {
        currentGameId = id;
        if (id) {
            const game = await dbOps.get('games', id);
            if (!game) return;
            el.gameName.value = game.name;
            el.streakCount.textContent = game.streak || 0;
            el.gameNotes.value = game.notes || '';
            el.deleteGameBtn.style.display = '';
        } else {
            currentGameId = null;
            el.gameName.value = '';
            el.streakCount.textContent = 0;
            el.gameNotes.value = '';
            el.deleteGameBtn.style.display = 'none';
        }
        navigateTo('gameDetailPage');
    }

    async function openBookDetail(id) {
        currentBookId = id;
        await populateBookshelfSelect(null);
        if (id) {
            const book = await dbOps.get('books', id);
            if (!book) return;
            el.bookTitle.value = book.title || '';
            el.bookAuthor.value = book.author || '';
            el.bookProgress.value = book.progress || 0;
            el.progressValue.textContent = `${book.progress || 0}%`;
            el.bookNotes.value = book.notes || '';
            await populateBookshelfSelect(book.bookshelf);
            el.deleteBookBtn.style.display = '';
        } else {
            currentBookId = null;
            el.bookTitle.value = '';
            el.bookAuthor.value = '';
            el.bookProgress.value = 0;
            el.progressValue.textContent = '0%';
            el.bookNotes.value = '';
            el.deleteBookBtn.style.display = 'none';
            // 默认选"想读"
            const shelves = await dbOps.getAll('bookshelves');
            const unreadShelf = shelves.find((s) => s.name === '想读');
            if (unreadShelf) await populateBookshelfSelect(unreadShelf.id);
        }
        navigateTo('bookDetailPage');
    }

    async function openBookshelfDetail(id) {
        currentBookshelfId = id;
        const shelf = await dbOps.get('bookshelves', id);
        if (!shelf) return;
        el.bookshelfName.textContent = shelf.name;
        exitSelectionMode();
        await renderBookshelfBooks();
        navigateTo('bookshelfDetailPage');
    }

    // ==========================================
    // 保存操作
    // ==========================================
    async function saveGame() {
        if (isSubmitting) return;
        const name = el.gameName.value.trim();
        if (!name) {
            showToast('请输入游戏名称');
            el.gameName.focus();
            return;
        }

        isSubmitting = true;
        haptic(15);
        try {
            const data = {
                name,
                streak: +el.streakCount.textContent || 0,
                notes: el.gameNotes.value.trim(),
                createdAt: currentGameId ? undefined : Date.now(),
            };

            if (currentGameId) {
                const existing = await dbOps.get('games', currentGameId);
                if (existing) {
                    data.createdAt = existing.createdAt;
                    data.lastCheckIn = existing.lastCheckIn;
                    await dbOps.put('games', { ...existing, ...data });
                }
            } else {
                await dbOps.add('games', data);
            }

            showToast('已保存 ✓');
            currentGameId = null;
            navigateTo('gamesPage');
            await renderGames();
        } catch (e) {
            console.error('保存失败', e);
            showToast('保存失败');
        } finally {
            isSubmitting = false;
        }
    }

    async function saveBook() {
        if (isSubmitting) return;
        const title = el.bookTitle.value.trim();
        if (!title) {
            showToast('请输入书名');
            el.bookTitle.focus();
            return;
        }

        isSubmitting = true;
        haptic(15);
        try {
            const bookshelfId = +el.bookBookshelf.value;
            const progress = +el.bookProgress.value;

            // 自动更新状态
            let status = 'unread';
            if (progress > 0 && progress < 100) status = 'reading';
            if (progress >= 100) status = 'read';

            const data = {
                title,
                author: el.bookAuthor.value.trim(),
                progress,
                status,
                bookshelf: bookshelfId,
                notes: el.bookNotes.value.trim(),
                createdAt: currentBookId ? undefined : Date.now(),
            };

            if (currentBookId) {
                const existing = await dbOps.get('books', currentBookId);
                if (existing) {
                    data.createdAt = existing.createdAt;
                    await dbOps.put('books', { ...existing, ...data });
                }
            } else {
                await dbOps.add('books', data);
            }

            showToast('已保存 ✓');
            currentBookId = null;
            navigateTo('booksPage');
            await renderBooks();
        } catch (e) {
            console.error('保存失败', e);
            showToast('保存失败');
        } finally {
            isSubmitting = false;
        }
    }

    // ==========================================
    // 删除操作
    // ==========================================
    async function deleteGame() {
        if (!currentGameId) return;
        if (!confirm('确定要删除这个游戏吗？')) return;
        haptic(20);
        try {
            await dbOps.delete('games', currentGameId);
            showToast('已删除');
            currentGameId = null;
            navigateTo('gamesPage');
            await renderGames();
        } catch (e) {
            showToast('删除失败');
        }
    }

    async function deleteBook() {
        if (!currentBookId) return;
        if (!confirm('确定要删除这本书吗？')) return;
        haptic(20);
        try {
            await dbOps.delete('books', currentBookId);
            showToast('已删除');
            currentBookId = null;
            navigateTo('booksPage');
            await renderBooks();
        } catch (e) {
            showToast('删除失败');
        }
    }

    // ==========================================
    // 游戏打卡
    // ==========================================
    async function checkIn() {
        haptic(30);
        const games = await dbOps.getAll('games');
        if (games.length === 0) {
            showToast('先添加一个游戏吧');
            return;
        }

        const today = new Date().setHours(0, 0, 0, 0);
        for (const g of games) {
            const last = g.lastCheckIn ? new Date(g.lastCheckIn).setHours(0, 0, 0, 0) : null;
            const yesterday = today - 86400000;

            if (last === today) {
                showToast('今日已打卡 ✓');
                return;
            }
            if (last === yesterday) {
                g.streak = (g.streak || 0) + 1;
            } else {
                g.streak = 1;
            }
            g.lastCheckIn = Date.now();
            await dbOps.put('games', g);
        }

        showToast('打卡成功 🎉');
        await renderGames();
    }

    // ==========================================
    // 书单多选模式
    // ==========================================
    function toggleBookSelection(bookId) {
        if (selectedBookIds.has(bookId)) {
            selectedBookIds.delete(bookId);
        } else {
            selectedBookIds.add(bookId);
        }
        updateSelectionUI();
        renderBookshelfBooks();
    }

    function updateSelectionUI() {
        const count = selectedBookIds.size;
        el.selectedCount.textContent = `${count}本已选`;
        el.selectionBar.classList.toggle('hidden', count === 0);
        isSelectingBooks = count > 0;
    }

    function exitSelectionMode() {
        selectedBookIds.clear();
        isSelectingBooks = false;
        el.selectionBar.classList.add('hidden');
    }

    async function moveSelectedBooks() {
        if (selectedBookIds.size === 0) return;

        const shelves = await dbOps.getAll('bookshelves');
        const names = shelves.map((s) => s.name).join(',');
        const targetName = prompt(`移动到哪个书单？\n可用: ${names}`, '在读');
        if (!targetName) return;

        const target = shelves.find((s) => s.name === targetName.trim());
        if (!target) {
            showToast('书单不存在');
            return;
        }

        haptic(20);
        const books = await dbOps.getAll('books');
        for (const id of selectedBookIds) {
            const book = books.find((b) => b.id === id);
            if (book) {
                book.bookshelf = target.id;
                await dbOps.put('books', book);
            }
        }

        showToast(`已移动到「${target.name}」`);
        exitSelectionMode();
        await renderBookshelfBooks();
    }

    // ==========================================
    // 书单名称编辑
    // ==========================================
    async function editBookshelfName() {
        const shelf = await dbOps.get('bookshelves', currentBookshelfId);
        if (!shelf) return;
        const newName = prompt('书单名称', shelf.name);
        if (!newName || newName.trim() === shelf.name) return;

        shelf.name = newName.trim();
        await dbOps.put('bookshelves', shelf);
        el.bookshelfName.textContent = shelf.name;
        showToast('已更新');
    }

    // ==========================================
    // 新增书单
    // ==========================================
    async function addBookshelf() {
        const name = prompt('书单名称');
        if (!name || !name.trim()) return;
        await dbOps.add('bookshelves', { name: name.trim() });
        showToast('书单已创建');
        await renderBookshelves();
    }

    // ==========================================
    // 暗色模式
    // ==========================================
    function applyDarkMode(isDark) {
        document.body.classList.toggle('dark', isDark);
        el.darkModeToggle.classList.toggle('active', isDark);
        el.darkModeToggle.setAttribute('aria-checked', isDark);
        localStorage.setItem('darkMode', isDark ? '1' : '0');
    }

    function initDarkMode() {
        const saved = localStorage.getItem('darkMode');
        const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        applyDarkMode(saved === '1' || (!saved && prefersDark));
    }

    // ==========================================
    // 震动开关
    // ==========================================
    function initHaptic() {
        const saved = localStorage.getItem('hapticEnabled');
        const enabled = saved !== '0';
        el.hapticToggle.classList.toggle('active', enabled);
        el.hapticToggle.setAttribute('aria-checked', enabled);
        localStorage.setItem('hapticEnabled', enabled ? '1' : '0');
    }

    // ==========================================
    // Service Worker 注册
    // ==========================================
    function registerSW() {
        if ('serviceWorker' in navigator) {
            navigator.serviceWorker
                .register('/sw.js')
                .then((reg) => {
                    console.log('Service Worker registered', reg.scope);
                })
                .catch((err) => {
                    console.error('SW registration failed', err);
                });
        }
    }

    // ==========================================
    // 工具函数
    // ==========================================
    function escapeHtml(str) {
        if (!str) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function formatDate(ts) {
        if (!ts) return '—';
        const d = new Date(ts);
        const now = new Date();
        const diff = now - d;
        if (diff < 86400000) return '今天';
        if (diff < 172800000) return '昨天';
        return `${d.getMonth() + 1}/${d.getDate()}`;
    }

    // ==========================================
    // 事件绑定
    // ==========================================
    function bindEvents() {
        // Tab 切换
        el.tabItems.forEach((tab) => {
            tab.addEventListener('click', () => {
                haptic(5);
                navigateTo(tab.dataset.page);
            });
        });

        // Header 操作
        el.backBtn.addEventListener('click', goBack);
        el.addBtn.addEventListener('click', () => {
            haptic(5);
            if (currentPage === 'gamesPage') openGameDetail(null);
            else if (currentPage === 'booksPage') openBookDetail(null);
            else if (currentPage === 'bookshelvesPage') addBookshelf();
        });

        // 游戏页
        el.checkInBtn.addEventListener('click', checkIn);

        // 游戏详情
        el.decreaseStreak.addEventListener('click', () => {
            const val = Math.max(0, +el.streakCount.textContent - 1);
            el.streakCount.textContent = val;
            haptic(5);
        });
        el.increaseStreak.addEventListener('click', () => {
            el.streakCount.textContent = +el.streakCount.textContent + 1;
            haptic(5);
        });
        el.saveGameBtn.addEventListener('click', saveGame);
        el.deleteGameBtn.addEventListener('click', deleteGame);

        // 书籍筛选
        el.segments.forEach((seg) => {
            seg.addEventListener('click', () => {
                el.segments.forEach((s) => s.classList.remove('active'));
                seg.classList.add('active');
                currentBookFilter = seg.dataset.status;
                renderBooks();
                haptic(5);
            });
        });

        // 书籍页新增
        el.addBookBtn.addEventListener('click', () => {
            haptic(5);
            openBookDetail(null);
        });

        // 书籍详情
        el.bookProgress.addEventListener('input', () => {
            el.progressValue.textContent = `${el.bookProgress.value}%`;
        });
        el.saveBookBtn.addEventListener('click', saveBook);
        el.deleteBookBtn.addEventListener('click', deleteBook);

        // 书单新增
        el.addBookshelfBtn.addEventListener('click', () => {
            haptic(5);
            addBookshelf();
        });

        // 书单详情
        el.editBookshelfBtn.addEventListener('click', () => {
            haptic(5);
            editBookshelfName();
        });
        el.cancelSelectionBtn.addEventListener('click', () => {
            exitSelectionMode();
            renderBookshelfBooks();
        });
        el.moveSelectedBtn.addEventListener('click', () => {
            haptic(5);
            moveSelectedBooks();
        });

        // 设置开关
        el.darkModeToggle.addEventListener('click', () => {
            const isDark = !document.body.classList.contains('dark');
            applyDarkMode(isDark);
            haptic(8);
        });
        el.hapticToggle.addEventListener('click', () => {
            const enabled = !el.hapticToggle.classList.contains('active');
            el.hapticToggle.classList.toggle('active', enabled);
            el.hapticToggle.setAttribute('aria-checked', enabled);
            localStorage.setItem('hapticEnabled', enabled ? '1' : '0');
            haptic(8);
        });

        // 键盘支持：Enter 键提交
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && currentPage === 'gameDetailPage') saveGame();
            if (e.key === 'Enter' && currentPage === 'bookDetailPage') saveBook();
        });
    }

    // ==========================================
    // 启动
    // ==========================================
    async function init() {
        try {
            await initDB();
            await seedDefaultData();
            initDarkMode();
            initHaptic();
            registerSW();
            bindEvents();
            await Promise.all([renderGames(), renderBooks(), renderBookshelves(), renderStats()]);
            console.log('Life Tracker initialized ✓');
        } catch (e) {
            console.error('初始化失败', e);
            showToast('应用初始化失败，请刷新重试');
        }
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
