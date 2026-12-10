const Files = require("./Files");
const Mail = require("./Mail");
const { UploadOfficeFile } = require("./common");

/** Sheets, Docs and Mail. */
function officeRoutes(fastify, options, done) {
    fastify.post("/listOfficeFiles", Files.ListOfficeFiles);
    fastify.post("/createOfficeFile", Files.CreateOfficeFile);
    fastify.post("/getOfficeFile", Files.GetOfficeFile);
    fastify.post("/saveOfficeFile", Files.SaveOfficeFile);
    fastify.post("/renameOfficeFile", Files.RenameOfficeFile);
    fastify.post("/starOfficeFile", Files.StarOfficeFile);
    fastify.post("/trashOfficeFile", Files.TrashOfficeFile);
    fastify.post("/deleteOfficeFile", Files.DeleteOfficeFile);
    fastify.post("/copyOfficeFile", Files.CopyOfficeFile);
    fastify.post("/getOfficeFileShares", Files.GetOfficeFileShares);
    fastify.post("/shareOfficeFile", Files.ShareOfficeFile);
    fastify.post("/setOfficeFileVisibility", Files.SetOfficeFileVisibility);
    fastify.post("/getOfficeFileKeys", Files.GetOfficeFileKeys);
    fastify.post("/saveOfficeFileKeys", Files.SaveOfficeFileKeys);
    fastify.post("/officeKeyNeeds", Files.OfficeKeyNeeds);
    fastify.post("/uploadOfficeFile", UploadOfficeFile);

    fastify.post("/getMailbox", Mail.GetMailbox);
    fastify.post("/getMailThread", Mail.GetMailThread);
    fastify.post("/mailReadPing", Mail.MailReadPing);
    fastify.post("/sendMail", Mail.SendMail);
    fastify.post("/saveMailDraft", Mail.SaveMailDraft);
    fastify.post("/getMailDraft", Mail.GetMailDraft);
    fastify.post("/deleteMailDraft", Mail.DeleteMailDraft);
    fastify.post("/updateMailThreads", Mail.UpdateMailThreads);
    fastify.post("/getMailCounts", Mail.GetMailCounts);
    fastify.post("/saveMailLabel", Mail.SaveMailLabel);
    fastify.post("/deleteMailLabel", Mail.DeleteMailLabel);
    fastify.post("/getMailSettings", Mail.GetMailSettings);
    fastify.post("/saveMailSettings", Mail.SaveMailSettings);
    fastify.post("/getMailContacts", Mail.GetMailContacts);
    fastify.post("/getMailAddresses", Mail.GetMailAddresses);
    fastify.post("/createMailAddress", Mail.CreateMailAddress);
    fastify.post("/deleteMailAddress", Mail.DeleteMailAddress);
    fastify.post("/assignMailAddress", Mail.AssignMailAddress);
    fastify.post("/setMailControls", Mail.SetMailControls);
    done();
}

module.exports = officeRoutes;
