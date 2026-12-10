const { excuteQuery } = require("../../../Database/db");
const { canManageUserType } = require("../../../Utils/Security");
const once = require("../../../Utils/once");

/** The salary table is made on first use, so a new server never fails to save or read a salary. */
const ensureTable = once(async () => {
    await excuteQuery(`
        CREATE TABLE IF NOT EXISTS user_salary (
            id INT NOT NULL AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            base_salary DECIMAL(12,2) DEFAULT 0.00,
            hourly_rate DECIMAL(10,2) DEFAULT 0.00,
            hra DECIMAL(10,2) DEFAULT 0.00,
            da DECIMAL(10,2) DEFAULT 0.00,
            special_allowance DECIMAL(10,2) DEFAULT 0.00,
            bonus DECIMAL(10,2) DEFAULT 0.00,
            pf_deduction DECIMAL(10,2) DEFAULT 0.00,
            tax_deduction DECIMAL(10,2) DEFAULT 0.00,
            other_deductions DECIMAL(10,2) DEFAULT 0.00,
            net_salary DECIMAL(12,2) DEFAULT 0.00,
            payment_cycle VARCHAR(20) DEFAULT 'monthly',
            bank_name VARCHAR(100) NULL,
            bank_account VARCHAR(100) NULL,
            bank_ifsc VARCHAR(50) NULL,
            upi_id VARCHAR(100) NULL,
            pan_no VARCHAR(50) NULL,
            effective_date DATE NULL,
            notes TEXT NULL,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
            KEY idx_user_id (user_id)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`);
    // bank details may arrive locked by the app ("e2c1:…"): a locked value is longer than what it holds
    await require("../Chat/E2E").widenToText("user_salary", ["bank_name", "bank_account", "bank_ifsc", "upi_id", "pan_no"]);
});

/** Salary of a user is visible/editable only to roles above them in the hierarchy. */
const canAccessSalary = async (req, userId) => {
    const rows = await excuteQuery("SELECT type FROM user WHERE id = ? LIMIT 1", [userId]);
    return !!rows?.length && canManageUserType(req.userdata?.type, rows[0].type);
};
const denied = (reply) => reply.code(403).send({
    error: "True",
    message: "Permission denied: you cannot access this user's salary.",
});

/**
 * 1. Get User Salary Details API
 */
const GetUserSalary = async (req, reply) => {
    try {
        const { user_id } = req.body?.data || req.body || {};

        if (!user_id) {
            return reply.send({
                error: "True",
                message: "User ID is required."
            });
        }

        if (!(await canAccessSalary(req, user_id))) return denied(reply);
        await ensureTable();

        const query = `
            SELECT * FROM user_salary 
            WHERE user_id = ? 
            ORDER BY id DESC LIMIT 1
        `;
        const result = await excuteQuery(query, [user_id]);
        const salaryData = result && result.length > 0 ? result[0] : null;

        return reply.status(200).send({
            error: "False",
            message: "Salary details retrieved successfully",
            data: salaryData
        });
    } catch (err) {
        console.error("GetUserSalary API Error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to get salary details",
        });
    }
};

/**
 * 2. Save / Update User Salary Details API
 */
const SaveUserSalary = async (req, reply) => {
    try {
        const {
            user_id,
            base_salary = 0,
            hourly_rate = 0,
            hra = 0,
            da = 0,
            special_allowance = 0,
            bonus = 0,
            pf_deduction = 0,
            tax_deduction = 0,
            other_deductions = 0,
            net_salary = 0,
            payment_cycle = 'monthly',
            bank_name = '',
            bank_account = '',
            bank_ifsc = '',
            upi_id = '',
            pan_no = '',
            effective_date = null,
            notes = ''
        } = req.body?.data || req.body || {};

        if (!user_id) {
            return reply.send({
                error: "True",
                message: "User ID is required."
            });
        }

        if (!(await canAccessSalary(req, user_id))) return denied(reply);
        await ensureTable();

        // Check if a salary record already exists
        const existing = await excuteQuery("SELECT id FROM user_salary WHERE user_id = ? LIMIT 1", [user_id]);

        if (existing && existing.length > 0) {
            const updateQuery = `
                UPDATE user_salary SET
                    base_salary = ?,
                    hourly_rate = ?,
                    hra = ?,
                    da = ?,
                    special_allowance = ?,
                    bonus = ?,
                    pf_deduction = ?,
                    tax_deduction = ?,
                    other_deductions = ?,
                    net_salary = ?,
                    payment_cycle = ?,
                    bank_name = ?,
                    bank_account = ?,
                    bank_ifsc = ?,
                    upi_id = ?,
                    pan_no = ?,
                    effective_date = ?,
                    notes = ?,
                    updated_at = NOW()
                WHERE user_id = ?
            `;
            await excuteQuery(updateQuery, [
                parseFloat(base_salary) || 0,
                parseFloat(hourly_rate) || 0,
                parseFloat(hra) || 0,
                parseFloat(da) || 0,
                parseFloat(special_allowance) || 0,
                parseFloat(bonus) || 0,
                parseFloat(pf_deduction) || 0,
                parseFloat(tax_deduction) || 0,
                parseFloat(other_deductions) || 0,
                parseFloat(net_salary) || 0,
                payment_cycle,
                bank_name,
                bank_account,
                bank_ifsc,
                upi_id,
                pan_no,
                effective_date || null,
                notes,
                user_id
            ]);
        } else {
            const insertQuery = `
                INSERT INTO user_salary (
                    user_id, base_salary, hourly_rate, hra, da, special_allowance, bonus,
                    pf_deduction, tax_deduction, other_deductions, net_salary,
                    payment_cycle, bank_name, bank_account, bank_ifsc, upi_id, pan_no,
                    effective_date, notes, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), NOW())
            `;
            await excuteQuery(insertQuery, [
                user_id,
                parseFloat(base_salary) || 0,
                parseFloat(hourly_rate) || 0,
                parseFloat(hra) || 0,
                parseFloat(da) || 0,
                parseFloat(special_allowance) || 0,
                parseFloat(bonus) || 0,
                parseFloat(pf_deduction) || 0,
                parseFloat(tax_deduction) || 0,
                parseFloat(other_deductions) || 0,
                parseFloat(net_salary) || 0,
                payment_cycle,
                bank_name,
                bank_account,
                bank_ifsc,
                upi_id,
                pan_no,
                effective_date || null,
                notes
            ]);
        }

        return reply.status(200).send({
            error: "False",
            message: "User salary details saved successfully."
        });
    } catch (err) {
        console.error("SaveUserSalary API Error:", err);
        return reply.status(500).send({
            error: "True",
            message: "Failed to save salary details",
        });
    }
};

module.exports = {
    ensureTable,
    GetUserSalary,
    SaveUserSalary
};
