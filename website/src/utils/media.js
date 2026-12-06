export const campusPhotoUrls = (site, lead, limit = 8) => {
  const urls = [];
  const push = (url) => {
    const value = String(url || "").trim();
    if (value && !urls.includes(value)) urls.push(value);
  };
  push(lead);
  push(site?.hero_image_url);
  (site?.gallery || []).forEach((item) => push(item.image_url));
  return urls.slice(0, limit);
};

export const itemImages = (item) => {
  const urls = [];
  const push = (url) => {
    const value = String(url || "").trim();
    if (value && !urls.includes(value)) urls.push(value);
  };
  (item?.images || []).forEach(push);
  push(item?.image_url);
  (item?.image_urls || []).forEach(push);
  return urls;
};
