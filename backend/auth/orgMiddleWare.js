// Middleware helper for organization isolation
function withOrg(filter, req, orgField = 'orgs') {
    return {
        ...filter,
        [orgField]: req.user.orgId
    };
}

module.exports = { withOrg };