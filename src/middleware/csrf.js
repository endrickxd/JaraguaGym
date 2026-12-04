const crypto=require('crypto');
module.exports=(req,res,next)=>{if(!req.session.csrfToken)req.session.csrfToken=crypto.randomBytes(32).toString('hex');res.locals.csrfToken=req.session.csrfToken;if(req.method==='POST'&&req.body?._csrf!==req.session.csrfToken)return res.status(403).send('Solicitud no válida. Recarga la página e inténtalo de nuevo.');next();};
