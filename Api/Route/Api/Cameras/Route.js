const C = require("./Cameras");

/** Office cameras (Admin only; each workspace has its own). */
function cameraRoutes(fastify, options, done) {
    fastify.post("/getCameras", C.GetCameras);
    fastify.post("/saveCamera", C.SaveCamera);
    fastify.post("/deleteCamera", C.DeleteCamera);
    fastify.post("/orderCameras", C.OrderCameras);
    fastify.post("/cameraWebrtc", C.CameraWebrtc);
    fastify.post("/cameraSnapshot", C.CameraSnapshot);
    fastify.post("/cameraServerStatus", C.CameraServerStatus);
    done();
}

module.exports = cameraRoutes;
