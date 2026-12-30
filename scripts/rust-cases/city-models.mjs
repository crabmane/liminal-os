// The gate for 3D models of src/core/city/glb.mjs, as the city's store uses it.
import store, { modelCases } from './city-store.mjs';
export default { ...store, cases: modelCases };
