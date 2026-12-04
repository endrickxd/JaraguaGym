const service=require('../services/dashboardService'); exports.index=(req,res)=>res.render('dashboard',{title:'Panel principal',data:service.getDashboard()});
