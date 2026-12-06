import { itemImages } from "../utils/media";

const CampusStory = ({ item, featured = false, onOpen }) => {
  const photos = itemImages(item);
  const cover = photos[0];
  const place = [item.semester, item.class_name].filter(Boolean).join(" · ");
  const openCover = () => {
    if (cover) onOpen?.({ url: cover, title: item.title });
  };

  return (
    <article className={featured ? "story is-feature" : "story"}>
      {cover ? (
        <button type="button" className="story-stage" onClick={openCover}>
          <img src={cover} alt="" />
          <span className="story-caption">
            <span className="story-kicker">{[item.posted_on, place].filter(Boolean).join(" · ")}</span>
            <strong>{item.title}</strong>
          </span>
        </button>
      ) : (
        <div className="story-stage is-empty">
          <span className="story-caption">
            <span className="story-kicker">{[item.posted_on, place].filter(Boolean).join(" · ")}</span>
            <strong>{item.title}</strong>
          </span>
        </div>
      )}
      <div className="story-copy">
        {item.body ? <p className="letter">{item.body}</p> : null}
        {photos.length > 1 ? (
          <div className="story-film">
            {photos.map((url) => (
              <button key={url} type="button" onClick={() => onOpen?.({ url, title: item.title })}>
                <img src={url} alt="" />
              </button>
            ))}
          </div>
        ) : null}
      </div>
    </article>
  );
};

export default CampusStory;
