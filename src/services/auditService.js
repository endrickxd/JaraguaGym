const db = require('../config/database');
exports.log = (userId, action, entity, entityId, details = {}) => db.prepare('INSERT INTO audit_log (user_id, action, entity, entity_id, details) VALUES (?,?,?,?,?)').run(userId || null, action, entity, entityId || null, JSON.stringify(details));
