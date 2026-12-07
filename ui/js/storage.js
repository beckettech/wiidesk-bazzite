var WiiDeskStorage = (function() {

    function load(key, fallback) {
        try {
            var raw = localStorage.getItem(key);
            if (raw) return JSON.parse(raw);
        } catch (e) {
            console.error('WiiDeskStorage: "' + key + '" in localStorage is corrupted, trying backup.', e);
        }
        try {
            var backupRaw = localStorage.getItem(key + '__backup');
            if (backupRaw) {
                var recovered = JSON.parse(backupRaw);
                console.warn('WiiDeskStorage: recovered "' + key + '" from localStorage backup.');
                localStorage.setItem(key, backupRaw);
                return recovered;
            }
        } catch (e) {
            console.error('WiiDeskStorage: "' + key + '" localStorage backup is ALSO corrupted.', e);
        }
        return fallback;
    }

    function save(key, data) {
        try {
            var json = JSON.stringify(data);
            localStorage.setItem(key, json);
            localStorage.setItem(key + '__backup', json);
            return true;
        } catch (e) {
            console.error('WiiDeskStorage: failed to save "' + key + '" to localStorage.', e);
            return false;
        }
    }

    return { load: load, save: save };
})();
