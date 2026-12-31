// /beta is now the early beta, which lives in the other worker. This one just passes
// requests on, so no address had to move and going back is one rollback.
export default {
	fetch(request, env) {
		return env.EARLY.fetch(request);
	}
};
